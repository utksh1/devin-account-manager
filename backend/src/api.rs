use crate::crypto;
use crate::devin_api::{self, DevinError};
use crate::models::*;
use crate::proxy_pool::{self, Strategy};
use crate::webhooks::{self, Event};
use crate::AppState;
use axum::extract::{Path, Query, State};
use axum::http::StatusCode;
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use rusqlite::params;
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

fn log_event(state: &AppState, level: &str, event: &str, account_id: Option<&str>, message: &str) {
    let conn = state.lock().unwrap();
    let _ = conn.execute(
        "INSERT INTO activity_log(ts, level, event, account_id, message) VALUES(?1,?2,?3,?4,?5)",
        params![now_ms(), level, event, account_id, message],
    );
}

/// Run blocking webhook sends on a dedicated thread (no nested runtime drop).
async fn futures_blocking_notify(
    hooks: Vec<Webhook>,
    event: Event,
    title: &str,
    message: &str,
) -> Vec<(String, Result<(), String>)> {
    let title = title.to_string();
    let message = message.to_string();
    tokio::task::spawn_blocking(move || webhooks::notify(&hooks, event, &title, &message))
        .await
        .unwrap_or_default()
}

/// Notify all webhooks subscribed to `event` (fire-and-forget, logs result).
async fn notify_webhooks(state: &AppState, event: Event, title: &str, message: &str) {
    let hooks = {
        let conn = state.lock().unwrap();
        list_webhook_rows(&conn)
    };
    let results = futures_blocking_notify(hooks, event, title, message).await;
    if let Ok(conn) = state.lock() {
        for (id, res) in results {
            let status = match res {
                Ok(()) => "ok".to_string(),
                Err(ref e) => format!("error: {e}"),
            };
            let _ = conn.execute(
                "UPDATE webhooks SET last_status=?2, last_sent_at=?3 WHERE id=?1",
                params![id, status, now_ms()],
            );
        }
    }
}

// ---------- row mappers ----------

fn account_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Account> {
    Ok(Account {
        id: row.get("id")?,
        email: row.get("email")?,
        nickname: row.get("nickname")?,
        user_id: row.get("user_id")?,
        plan: row.get("plan")?,
        plan_title: row.get("plan_title")?,
        session_token: row.get("session_token")?,
        session_user_id: row.get("session_user_id")?,
        status: row.get("status")?,
        last_error: row.get("last_error")?,
        is_active: row.get::<_, i64>("is_active")? != 0,
        group_id: row.get("group_id")?,
        proxy_id: row.get("proxy_id")?,
        machine_id: row.get("machine_id")?,
        acu_used: row.get("acu_used")?,
        acu_limit: row.get("acu_limit")?,
        plan_expires_at: row.get("plan_expires_at")?,
        days_remaining: row.get("days_remaining")?,
        last_checked_at: row.get("last_checked_at")?,
        last_used_at: row.get("last_used_at")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        tags: Vec::new(),
    })
}

fn load_tags(conn: &rusqlite::Connection, account_id: &str) -> Vec<String> {
    let mut stmt = conn
        .prepare("SELECT tag_id FROM account_tags WHERE account_id = ?1")
        .expect("prepare");
    stmt.query_map(params![account_id], |r| r.get::<_, String>(0))
        .map(|rows| rows.filter_map(|r| r.ok()).collect())
        .unwrap_or_default()
}

fn account_with_tags(
    conn: &rusqlite::Connection,
    row: &rusqlite::Row<'_>,
) -> rusqlite::Result<Account> {
    let mut a = account_from_row(row)?;
    a.tags = load_tags(conn, &a.id);
    Ok(a)
}

fn set_account_tags(
    conn: &rusqlite::Connection,
    account_id: &str,
    tags: &[String],
) -> rusqlite::Result<()> {
    conn.execute(
        "DELETE FROM account_tags WHERE account_id = ?1",
        params![account_id],
    )?;
    for t in tags {
        let exists: bool = conn
            .query_row("SELECT COUNT(1) FROM tags WHERE id=?1", params![t], |r| {
                r.get::<_, i64>(0)
            })
            .map(|c| c > 0)
            .unwrap_or(false);
        if exists {
            conn.execute(
                "INSERT OR IGNORE INTO account_tags(account_id, tag_id) VALUES(?1,?2)",
                params![account_id, t],
            )?;
        }
    }
    Ok(())
}

fn proxy_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Proxy> {
    Ok(Proxy {
        id: row.get("id")?,
        label: row.get("label")?,
        protocol: row.get("protocol")?,
        host: row.get("host")?,
        port: row.get("port")?,
        username: row.get("username")?,
        password: row.get("password")?,
        status: row.get("status")?,
        latency_ms: row.get("latency_ms")?,
        last_tested_at: row.get("last_tested_at")?,
        last_error: row.get("last_error")?,
        used_count: row.get("used_count")?,
        fail_count: row.get("fail_count")?,
        last_used_at: row.get("last_used_at")?,
        enabled: row.get::<_, i64>("enabled")? != 0,
        strategy: None,
        created_at: row.get("created_at")?,
    })
}

fn webhook_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Webhook> {
    let events_raw: String = row.get("events")?;
    let events: Vec<String> = serde_json::from_str(&events_raw).unwrap_or_default();
    Ok(Webhook {
        id: row.get("id")?,
        kind: row.get("kind")?,
        url: row.get("url")?,
        label: row.get("label")?,
        enabled: row.get::<_, i64>("enabled")? != 0,
        telegram_chat_id: row.get("telegram_chat_id")?,
        custom_template: row.get("custom_template")?,
        events,
        last_status: row.get("last_status")?,
        last_sent_at: row.get("last_sent_at")?,
        created_at: row.get("created_at")?,
    })
}

fn list_webhook_rows(conn: &rusqlite::Connection) -> Vec<Webhook> {
    let mut stmt = match conn.prepare("SELECT * FROM webhooks") {
        Ok(s) => s,
        Err(_) => return Vec::new(),
    };
    stmt.query_map([], webhook_from_row)
        .map(|rows| rows.filter_map(|r| r.ok()).collect())
        .unwrap_or_default()
}

fn task_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
    Ok(Task {
        id: row.get("id")?,
        kind: row.get("kind")?,
        status: row.get("status")?,
        progress: row.get("progress")?,
        total: row.get("total")?,
        done: row.get("done")?,
        failed: row.get("failed")?,
        message: row.get("message")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
    })
}

fn machine_id_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<MachineId> {
    Ok(MachineId {
        id: row.get("id")?,
        value: row.get("value")?,
        account_id: row.get("account_id")?,
        label: row.get("label")?,
        created_at: row.get("created_at")?,
    })
}

fn group_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Group> {
    Ok(Group {
        id: row.get("id")?,
        name: row.get("name")?,
        description: row.get("description")?,
        color: row.get("color")?,
        sort_order: row.get("sort_order")?,
        created_at: row.get("created_at")?,
    })
}

fn tag_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<Tag> {
    Ok(Tag {
        id: row.get("id")?,
        name: row.get("name")?,
        color: row.get("color")?,
    })
}

/// Create a task row (task center) and return its id.
fn create_task(state: &AppState, kind: &str, total: i64, message: &str) -> String {
    let id = uuid::Uuid::new_v4().to_string();
    let conn = state.lock().unwrap();
    let _ = conn.execute(
        "INSERT INTO tasks(id, kind, status, total, message, created_at, updated_at) VALUES(?1,?2,'running',?3,?4,?5,?5)",
        params![id, kind, total, message, now_ms()],
    );
    id
}

fn update_task(state: &AppState, id: &str, done: i64, failed: i64, message: &str) {
    let conn = state.lock().unwrap();
    let total: i64 = conn
        .query_row("SELECT total FROM tasks WHERE id=?1", params![id], |r| {
            r.get(0)
        })
        .unwrap_or(1);
    let progress = if total > 0 {
        done as f64 / total as f64
    } else {
        1.0
    };
    let status = if done >= total {
        "completed"
    } else {
        "running"
    };
    let _ = conn.execute(
        "UPDATE tasks SET done=?2, failed=?3, progress=?4, status=?5, message=?6, updated_at=?7 WHERE id=?1",
        params![id, done, failed, progress, status, message, now_ms()],
    );
}

// ---------- account handlers ----------

async fn list_accounts(State(state): State<AppState>) -> Json<Value> {
    let conn = state.lock().unwrap();
    let mut stmt = conn
        .prepare("SELECT * FROM accounts ORDER BY is_active DESC, created_at ASC")
        .expect("prepare");
    let accounts: Vec<Account> = stmt
        .query_map([], |row| account_with_tags(&conn, row))
        .expect("query")
        .filter_map(|r| r.ok())
        .collect();
    Json(json!({ "accounts": accounts }))
}

async fn get_account(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let conn = state.lock().unwrap();
    let row = conn.query_row("SELECT * FROM accounts WHERE id=?1", params![id], |row| {
        account_with_tags(&conn, row)
    });
    match row {
        Ok(a) => Ok(Json(json!({ "account": a }))),
        Err(_) => Err((
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "account not found" })),
        )),
    }
}

async fn create_account(
    State(state): State<AppState>,
    Json(body): Json<NewAccount>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    if body.email.trim().is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "email is required" })),
        ));
    }
    let id = uuid::Uuid::new_v4().to_string();
    let now = now_ms();
    {
        let conn = state.lock().unwrap();
        let dup: Option<String> = conn
            .query_row(
                "SELECT id FROM accounts WHERE email = ?1",
                params![body.email.trim()],
                |r| r.get(0),
            )
            .ok();
        if dup.is_some() {
            return Err((
                StatusCode::CONFLICT,
                Json(json!({ "error": "account with this email already exists" })),
            ));
        }
        conn.execute(
            "INSERT INTO accounts(id, email, nickname, plan, plan_title, session_token, session_user_id, status, is_active, group_id, proxy_id, created_at, updated_at)
             VALUES(?1,?2,?3,?4,?5,?6,?7,'unknown',0,?8,?9,?10,?10)",
            params![
                id,
                body.email.trim(),
                body.nickname,
                body.plan.as_deref().unwrap_or("Free"),
                body.plan_title,
                body.session_token,
                body.session_user_id,
                body.group_id,
                body.proxy_id,
                now
            ],
        )
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))))?;
        if let Some(tags) = &body.tags {
            let _ = set_account_tags(&conn, &id, tags);
        }
    }
    log_event(
        &state,
        "info",
        "account.add",
        Some(&id),
        &format!("added account {}", body.email),
    );
    get_account(State(state), Path(id)).await
}

async fn update_account(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<UpdateAccount>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    {
        let conn = state.lock().unwrap();
        let exists: bool = conn
            .query_row(
                "SELECT COUNT(1) FROM accounts WHERE id=?1",
                params![id],
                |r| r.get::<_, i64>(0),
            )
            .map(|c| c > 0)
            .unwrap_or(false);
        if !exists {
            return Err((
                StatusCode::NOT_FOUND,
                Json(json!({ "error": "account not found" })),
            ));
        }
        if let Some(email) = &body.email {
            conn.execute(
                "UPDATE accounts SET email=?2 WHERE id=?1",
                params![id, email.trim()],
            )
            .map_err(|e| {
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "error": e.to_string() })),
                )
            })?;
        }
        if let Some(n) = &body.nickname {
            let _ = conn.execute(
                "UPDATE accounts SET nickname=?2 WHERE id=?1",
                params![id, n],
            );
        }
        if let Some(p) = &body.plan {
            let _ = conn.execute("UPDATE accounts SET plan=?2 WHERE id=?1", params![id, p]);
        }
        if let Some(pt) = &body.plan_title {
            let _ = conn.execute(
                "UPDATE accounts SET plan_title=?2 WHERE id=?1",
                params![id, pt],
            );
        }
        if let Some(t) = &body.session_token {
            let _ = conn.execute(
                "UPDATE accounts SET session_token=?2, status='unknown', last_error=NULL WHERE id=?1",
                params![id, t],
            );
        }
        if let Some(u) = &body.session_user_id {
            let _ = conn.execute(
                "UPDATE accounts SET session_user_id=?2 WHERE id=?1",
                params![id, u],
            );
        }
        if body.group_id.is_some() {
            let _ = conn.execute(
                "UPDATE accounts SET group_id=?2 WHERE id=?1",
                params![id, body.group_id],
            );
        }
        if body.proxy_id.is_some() {
            let _ = conn.execute(
                "UPDATE accounts SET proxy_id=?2 WHERE id=?1",
                params![id, body.proxy_id],
            );
        }
        if let Some(tags) = &body.tags {
            let _ = set_account_tags(&conn, &id, tags);
        }
        let _ = conn.execute(
            "UPDATE accounts SET updated_at=?2 WHERE id=?1",
            params![id, now_ms()],
        );
    }
    log_event(
        &state,
        "info",
        "account.update",
        Some(&id),
        "account updated",
    );
    get_account(State(state), Path(id)).await
}

async fn delete_account(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let email: Option<String>;
    {
        let conn = state.lock().unwrap();
        email = conn
            .query_row("SELECT email FROM accounts WHERE id=?1", params![id], |r| {
                r.get(0)
            })
            .ok();
        let n = conn
            .execute("DELETE FROM accounts WHERE id=?1", params![id])
            .unwrap_or(0);
        if n == 0 {
            return Err((StatusCode::NOT_FOUND, Json(json!({ "error": "not found" }))));
        }
    }
    log_event(
        &state,
        "info",
        "account.delete",
        Some(&id),
        &format!("deleted account {}", email.unwrap_or_default()),
    );
    Ok(Json(json!({ "ok": true })))
}

async fn switch_account(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let email: String;
    {
        let conn = state.lock().unwrap();
        let row = conn.query_row("SELECT email FROM accounts WHERE id=?1", params![id], |r| {
            r.get(0)
        });
        match row {
            Ok(e) => email = e,
            Err(_) => return Err((StatusCode::NOT_FOUND, Json(json!({ "error": "not found" })))),
        }
        conn.execute("UPDATE accounts SET is_active = 0 WHERE is_active = 1", [])
            .unwrap_or(0);
        conn.execute(
            "UPDATE accounts SET is_active = 1, last_used_at = ?2, status = CASE WHEN status='unknown' THEN 'active' ELSE status END WHERE id=?1",
            params![id, now_ms()],
        )
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))))?;
    }
    log_event(
        &state,
        "info",
        "account.switch",
        Some(&id),
        &format!("switched active account to {email}"),
    );
    notify_webhooks(
        &state,
        Event::AccountSwitched,
        "Account switched",
        &format!("Active account is now {email}"),
    )
    .await;
    Ok(Json(json!({ "ok": true, "activeAccountId": id })))
}

/// Check one account against Devin APIs and refresh its plan/usage fields.
/// Honors the account's bound proxy for the egress.
async fn check_account(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let token: Option<String>;
    let proxy_url_opt: Option<String>;
    {
        let conn = state.lock().unwrap();
        let row: Option<(Option<String>, Option<String>)> = conn
            .query_row(
                "SELECT a.session_token, CASE WHEN p.host IS NULL THEN NULL ELSE p.protocol || '://' || p.host || ':' || p.port END
                 FROM accounts a LEFT JOIN proxies p ON p.id = a.proxy_id WHERE a.id=?1",
                params![id],
                |r| Ok((r.get::<_, Option<String>>(0)?, r.get::<_, Option<String>>(1)?)),
            )
            .ok();
        token = row.as_ref().and_then(|(t, _)| t.clone());
        proxy_url_opt = row.and_then(|(_, p)| p);
    }
    let Some(cookie) = token else {
        {
            let conn = state.lock().unwrap();
            let _ = conn.execute(
                "UPDATE accounts SET status='error', last_error='no session token stored' WHERE id=?1",
                params![id],
            );
        }
        log_event(
            &state,
            "warn",
            "account.check",
            Some(&id),
            "no session token stored",
        );
        return Ok(Json(
            json!({ "ok": false, "error": "no session token stored" }),
        ));
    };

    let cookie2 = cookie.clone();
    let proxy2 = proxy_url_opt.clone();
    let api_result = tokio::task::spawn_blocking(move || {
        devin_api::fetch_subscription(&cookie2, proxy2.as_deref()).and_then(|sub| {
            let usage = devin_api::fetch_usage(&cookie2, proxy2.as_deref())?;
            Ok((sub, usage))
        })
    })
    .await
    .unwrap_or_else(|e| Err(DevinError::Network(e.to_string())));

    match api_result {
        Ok((sub, usage)) => {
            let plan_title = sub
                .pointer("/title")
                .and_then(|v| v.as_str())
                .or(sub.pointer("/plan/title").and_then(|v| v.as_str()))
                .or(sub.pointer("/plan_name").and_then(|v| v.as_str()))
                .map(|s| s.to_string());
            let acu_used = usage
                .pointer("/acu_used")
                .or(usage.pointer("/usage/acu_used"))
                .or(usage.pointer("/used_acu"))
                .or(usage.pointer("/current"))
                .and_then(|v| v.as_f64());
            let acu_limit = usage
                .pointer("/acu_limit")
                .or(usage.pointer("/usage/acu_limit"))
                .or(usage.pointer("/limit"))
                .and_then(|v| v.as_f64());
            let days = usage
                .pointer("/days_remaining")
                .and_then(|v| v.as_i64())
                .or(sub.pointer("/days_remaining").and_then(|v| v.as_i64()));
            let plan = plan_title
                .clone()
                .map(|t| devin_api::classify_plan(&t))
                .unwrap_or_else(|| "Free".into());
            {
                let conn = state.lock().unwrap();
                conn.execute(
                    "UPDATE accounts SET plan=?2, plan_title=?3, acu_used=COALESCE(?4, acu_used), acu_limit=COALESCE(?5, acu_limit),
                     days_remaining=COALESCE(?6, days_remaining), status='active', last_error=NULL, last_checked_at=?7, updated_at=?7
                     WHERE id=?1",
                    params![id, plan, plan_title, acu_used, acu_limit, days, now_ms()],
                )
                .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))))?;
            }
            log_event(
                &state,
                "info",
                "account.check",
                Some(&id),
                "usage refreshed",
            );
            get_account(State(state), Path(id)).await
        }
        Err(e) => {
            let msg = e.to_string();
            let unauthorized = matches!(e, DevinError::Unauthorized(_));
            {
                let conn = state.lock().unwrap();
                let status = if unauthorized { "expired" } else { "error" };
                conn.execute(
                    "UPDATE accounts SET status=?2, last_error=?3, last_checked_at=?4, updated_at=?4 WHERE id=?1",
                    params![id, status, msg, now_ms()],
                )
                .unwrap_or(0);
            }
            log_event(
                &state,
                "warn",
                "account.check",
                Some(&id),
                &format!("check failed: {msg}"),
            );
            notify_webhooks(&state, Event::CheckFailed, "Check failed", &msg).await;
            get_account(State(state), Path(id)).await
        }
    }
}

/// Batch check all accounts; creates a task in the task center.
async fn check_all_accounts(State(state): State<AppState>) -> Json<Value> {
    let ids: Vec<String> = {
        let conn = state.lock().unwrap();
        let mut stmt = conn.prepare("SELECT id FROM accounts").expect("prepare");
        stmt.query_map([], |r| r.get::<_, String>(0))
            .map(|rows| rows.filter_map(|r| r.ok()).collect())
            .unwrap_or_default()
    };
    let total = ids.len() as i64;
    let task_id = create_task(&state, "check-all", total, "Checking all accounts");
    let mut ok = 0;
    let mut failed = 0;
    for (i, id) in ids.iter().enumerate() {
        let ok_one = check_account(State(state.clone()), Path(id.clone()))
            .await
            .map(|v| {
                v.get("account")
                    .and_then(|a| a.get("status"))
                    .and_then(|s| s.as_str())
                    .map(|s| s == "active")
                    .unwrap_or(false)
            })
            .unwrap_or(false);
        if ok_one {
            ok += 1
        } else {
            failed += 1
        }
        update_task(
            &state,
            &task_id,
            (i + 1) as i64,
            failed,
            "checking accounts…",
        );
    }
    update_task(&state, &task_id, total, failed, "completed");
    notify_webhooks(
        &state,
        Event::BatchCompleted,
        "Batch check completed",
        &format!("{ok} ok, {failed} failed"),
    )
    .await;
    Json(json!({ "ok": true, "task": task_id, "done": ok, "failed": failed }))
}

async fn account_stats(State(state): State<AppState>) -> Json<Value> {
    let conn = state.lock().unwrap();
    let total: i64 = conn
        .query_row("SELECT COUNT(1) FROM accounts", [], |r| r.get(0))
        .unwrap_or(0);
    let active: i64 = conn
        .query_row(
            "SELECT COUNT(1) FROM accounts WHERE status='active'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let error: i64 = conn
        .query_row(
            "SELECT COUNT(1) FROM accounts WHERE status IN ('error','expired')",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let expiring: i64 = conn
        .query_row(
            "SELECT COUNT(1) FROM accounts WHERE days_remaining IS NOT NULL AND days_remaining <= 7",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let high_usage: i64 = conn
        .query_row(
            "SELECT COUNT(1) FROM accounts WHERE acu_limit > 0 AND acu_used / acu_limit >= 0.8 AND status='active'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    Json(json!({
        "total": total, "active": active, "error": error,
        "expiringSoon": expiring, "highUsage": high_usage,
    }))
}

// ---------- login-capture (registration) ----------

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct LoginCaptureBody {
    email: String,
    password: Option<String>,
    session_token: Option<String>,
    nickname: Option<String>,
    group_id: Option<String>,
    proxy_id: Option<String>,
}

/// Login-capture: POST /api/auth1/password/login with the account's credentials,
/// capture the returned session cookie, and store the account.
/// Falls back to the manually supplied session_token when login is unavailable.
async fn login_capture(
    State(state): State<AppState>,
    Json(body): Json<LoginCaptureBody>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let proxy_url_opt: Option<String> = body.proxy_id.as_ref().and_then(|pid| {
        let conn = state.lock().unwrap();
        conn.query_row(
            "SELECT protocol || '://' || host || ':' || port FROM proxies WHERE id=?1",
            params![pid],
            |r| r.get::<_, String>(0),
        )
        .ok()
    });

    let email = body.email.trim().to_string();
    let mut session_token = body.session_token.clone().unwrap_or_default();
    let mut login_ok = false;
    let mut login_err: Option<String> = None;

    if let Some(password) = &body.password {
        let email2 = email.clone();
        let password2 = password.clone();
        let proxy2 = proxy_url_opt.clone();
        let res = tokio::task::spawn_blocking(move || {
            devin_api::password_login(&email2, &password2, proxy2.as_deref())
        })
        .await
        .unwrap_or(Err(DevinError::Network("join error".into())));
        match res {
            Ok((Some(cookies), _)) => {
                session_token = cookies;
                login_ok = true;
            }
            Ok((None, _)) => {
                login_err = Some("login succeeded but no session cookie returned".into());
            }
            Err(e) => {
                login_err = Some(e.to_string());
            }
        }
    }

    if session_token.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({
                "error": "login failed and no session token provided",
                "loginError": login_err.unwrap_or_else(|| "no password supplied".into()),
            })),
        ));
    }

    // store / update account — DB work scoped so no guard lives across an await
    let normalized = devin_api::normalize_session_token(&session_token);
    let id = uuid::Uuid::new_v4().to_string();
    let now = now_ms();
    let existing_id: Option<String> = {
        let conn = state.lock().unwrap();
        let existing: Option<String> = conn
            .query_row(
                "SELECT id FROM accounts WHERE email=?1",
                params![&email],
                |r| r.get(0),
            )
            .ok();
        if let Some(eid) = existing {
            conn.execute(
                "UPDATE accounts SET session_token=?2, session_user_id=NULL, status='unknown', last_error=NULL, updated_at=?3 WHERE id=?1",
                params![eid, normalized, now],
            )
            .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))))?;
            Some(eid)
        } else {
            conn.execute(
                "INSERT INTO accounts(id, email, nickname, session_token, status, group_id, proxy_id, created_at, updated_at)
                 VALUES(?1,?2,?3,?4,'unknown',?5,?6,?7,?7)",
                params![id, email, body.nickname, normalized, body.group_id, body.proxy_id, now],
            )
            .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))))?;
            None
        }
    };
    if let Some(eid) = existing_id {
        log_event(
            &state,
            if login_ok { "info" } else { "warn" },
            "account.login",
            Some(&eid),
            &format!("session captured for {email} (login_ok={login_ok})"),
        );
        if login_ok {
            notify_webhooks(&state, Event::LoginSuccess, "Login captured", &email).await;
        }
        return get_account(State(state), Path(eid)).await;
    }
    log_event(
        &state,
        if login_ok { "info" } else { "warn" },
        "account.login",
        Some(&id),
        &format!(
            "session captured for {} (login_ok={})",
            body.email, login_ok
        ),
    );
    if login_ok {
        notify_webhooks(&state, Event::LoginSuccess, "Login captured", &email).await;
    } else {
        notify_webhooks(
            &state,
            Event::LoginFailed,
            "Login failed",
            login_err.as_deref().unwrap_or("unknown"),
        )
        .await;
    }
    get_account(State(state), Path(id)).await
}

/// Batch login-capture: list of {email, password?, sessionToken?} entries.
async fn batch_login_capture(
    State(state): State<AppState>,
    Json(body): Json<Value>,
) -> Json<Value> {
    let items = body
        .pointer("/accounts")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let total = items.len() as i64;
    let task_id = create_task(&state, "batch-login", total, "Batch login capture");
    let mut ok = 0;
    let mut failed = 0;
    let mut errors: Vec<String> = Vec::new();
    for (i, item) in items.iter().enumerate() {
        let email = item
            .get("email")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let password = item.get("password").and_then(|v| v.as_str());
        let token = item.get("sessionToken").and_then(|v| v.as_str());
        if email.is_empty() || (password.is_none() && token.is_none()) {
            failed += 1;
            errors.push(format!("#{}: missing email or credentials", i + 1));
            continue;
        }
        let lc_body = LoginCaptureBody {
            email,
            password: password.map(|s| s.to_string()),
            session_token: token.map(|s| s.to_string()),
            nickname: item
                .get("nickname")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            group_id: item
                .get("groupId")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
            proxy_id: item
                .get("proxyId")
                .and_then(|v| v.as_str())
                .map(|s| s.to_string()),
        };
        match login_capture(State(state.clone()), Json(lc_body)).await {
            Ok(_) => ok += 1,
            Err((_, err)) => {
                failed += 1;
                errors.push(format!(
                    "{}: {}",
                    item.get("email").and_then(|v| v.as_str()).unwrap_or("?"),
                    err.get("error")
                        .and_then(|v| v.as_str())
                        .unwrap_or("unknown")
                ));
            }
        }
        update_task(&state, &task_id, ok + failed, failed, "capturing sessions…");
    }
    update_task(&state, &task_id, total, failed, "completed");
    notify_webhooks(
        &state,
        Event::BatchCompleted,
        "Batch login completed",
        &format!("{ok} captured, {failed} failed"),
    )
    .await;
    Json(json!({ "success": ok, "failed": failed, "errors": errors, "task": task_id }))
}

// ---------- proxies ----------

async fn list_proxies(State(state): State<AppState>) -> Json<Value> {
    let conn = state.lock().unwrap();
    let mut stmt = conn
        .prepare("SELECT * FROM proxies ORDER BY created_at")
        .expect("prepare");
    let proxies: Vec<Proxy> = stmt
        .query_map([], proxy_from_row)
        .expect("query")
        .filter_map(|r| r.ok())
        .collect();
    Json(json!({ "proxies": proxies }))
}

async fn create_proxy(
    State(state): State<AppState>,
    Json(body): Json<NewProxy>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    if body.host.trim().is_empty() || body.port <= 0 {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "host and port are required" })),
        ));
    }
    let id = uuid::Uuid::new_v4().to_string();
    {
        let conn = state.lock().unwrap();
        conn.execute(
            "INSERT INTO proxies(id, label, protocol, host, port, username, password, enabled, created_at)
             VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            params![
                id,
                body.label,
                body.protocol.as_deref().unwrap_or("http"),
                body.host.trim(),
                body.port,
                body.username,
                body.password,
                body.enabled.unwrap_or(true) as i64,
                now_ms()
            ],
        )
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))))?;
    }
    log_event(
        &state,
        "info",
        "proxy.add",
        None,
        &format!("added proxy {}:{}", body.host, body.port),
    );
    Ok(Json(json!({ "id": id })))
}

async fn delete_proxy(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    {
        let conn = state.lock().unwrap();
        let n = conn
            .execute("DELETE FROM proxies WHERE id=?1", params![id])
            .unwrap_or(0);
        if n == 0 {
            return Err((StatusCode::NOT_FOUND, Json(json!({ "error": "not found" }))));
        }
    }
    Ok(Json(json!({ "ok": true })))
}

/// Validate (health-check) one proxy.
async fn check_proxy(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let proxy: Option<Proxy> = {
        let conn = state.lock().unwrap();
        conn.query_row("SELECT * FROM proxies WHERE id=?1", params![id], |r| {
            proxy_from_row(r)
        })
        .ok()
    };
    let Some(p) = proxy else {
        return Err((StatusCode::NOT_FOUND, Json(json!({ "error": "not found" }))));
    };
    let pid = p.id.clone();
    let hostport = format!("{}:{}", p.host, p.port);
    let res = tokio::task::spawn_blocking(move || proxy_pool::validate(&p))
        .await
        .unwrap_or((false, None, Some("join error".into())));
    let (ok, latency, err) = res;
    {
        let conn = state.lock().unwrap();
        let status = if ok { "alive" } else { "dead" };
        let _ = conn.execute(
            "UPDATE proxies SET status=?2, latency_ms=?3, last_error=?4, last_tested_at=?5 WHERE id=?1",
            params![pid, status, latency, err, now_ms()],
        );
    }
    log_event(
        &state,
        if ok { "info" } else { "warn" },
        "proxy.check",
        None,
        &format!(
            "proxy {hostport} {}: {}",
            if ok { "alive" } else { "dead" },
            err.as_deref()
                .map(|_| "ok".to_string())
                .unwrap_or_else(|| format!("{}ms", latency.unwrap_or(0)))
        ),
    );
    Ok(Json(
        json!({ "ok": ok, "latencyMs": latency, "error": err }),
    ))
}

/// Validate all enabled proxies (task-tracked).
async fn check_all_proxies(State(state): State<AppState>) -> Json<Value> {
    let ids: Vec<String> = {
        let conn = state.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT id FROM proxies WHERE enabled=1")
            .expect("prepare");
        stmt.query_map([], |r| r.get::<_, String>(0))
            .map(|rows| rows.filter_map(|r| r.ok()).collect())
            .unwrap_or_default()
    };
    let total = ids.len() as i64;
    let task_id = create_task(&state, "check-proxies", total, "Validating proxies");
    let mut alive = 0;
    for (i, id) in ids.iter().enumerate() {
        let ok = check_proxy(State(state.clone()), Path(id.clone()))
            .await
            .map(|v| v.get("ok").and_then(|b| b.as_bool()).unwrap_or(false))
            .unwrap_or(false);
        if ok {
            alive += 1
        }
        update_task(&state, &task_id, (i + 1) as i64, 0, "validating proxies…");
    }
    update_task(&state, &task_id, total, 0, "completed");
    Json(json!({ "ok": true, "alive": alive, "total": total, "task": task_id }))
}

/// Pick a proxy by strategy (for external tooling / registration flows).
async fn pick_proxy(State(state): State<AppState>, Query(q): Query<StrategyBody>) -> Json<Value> {
    static COUNTER: AtomicUsize = AtomicUsize::new(0);
    let (proxies, strategy_str): (Vec<Proxy>, String) = {
        let conn = state.lock().unwrap();
        let mut stmt = conn
            .prepare(
                "SELECT * FROM proxies WHERE enabled=1 AND status IN ('alive','untested','slow')",
            )
            .expect("prepare");
        let list: Vec<Proxy> = stmt
            .query_map([], proxy_from_row)
            .expect("query")
            .filter_map(|r| r.ok())
            .collect();
        (list, q.strategy.unwrap_or_else(|| "round_robin".into()))
    };
    let strategy = Strategy::parse(&strategy_str);
    let mut counter = COUNTER.fetch_add(1, Ordering::SeqCst);
    let picked = proxy_pool::pick(&proxies, strategy, &mut counter).map(|p| {
        json!({
            "id": p.id, "protocol": p.protocol, "host": p.host, "port": p.port,
            "status": p.status, "strategy": strategy.as_str(),
        })
    });
    Json(json!({ "proxy": picked, "strategy": strategy.as_str() }))
}

#[derive(Deserialize, Default)]
struct StrategyBody {
    strategy: Option<String>,
}

// ---------- webhooks ----------

async fn list_webhooks(State(state): State<AppState>) -> Json<Value> {
    let hooks = {
        let conn = state.lock().unwrap();
        list_webhook_rows(&conn)
    };
    let events: Vec<Value> = webhooks::ALL_EVENTS
        .iter()
        .map(|e| json!({ "value": e.as_str(), "label": e.label() }))
        .collect();
    Json(json!({ "webhooks": hooks, "events": events }))
}

async fn create_webhook(
    State(state): State<AppState>,
    Json(body): Json<NewWebhook>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    if body.url.trim().is_empty() || body.kind.trim().is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "kind and url are required" })),
        ));
    }
    let id = uuid::Uuid::new_v4().to_string();
    {
        let conn = state.lock().unwrap();
        let events_json =
            serde_json::to_string(&body.events.unwrap_or_default()).unwrap_or_else(|_| "[]".into());
        conn.execute(
            "INSERT INTO webhooks(id, kind, url, label, enabled, telegram_chat_id, custom_template, events, created_at)
             VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
            params![
                id,
                body.kind.trim(),
                body.url.trim(),
                body.label,
                body.enabled.unwrap_or(true) as i64,
                body.telegram_chat_id,
                body.custom_template,
                events_json,
                now_ms()
            ],
        )
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))))?;
    }
    log_event(
        &state,
        "info",
        "webhook.add",
        None,
        &format!("added webhook {}", body.kind),
    );
    Ok(Json(json!({ "id": id })))
}

async fn delete_webhook(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    {
        let conn = state.lock().unwrap();
        let n = conn
            .execute("DELETE FROM webhooks WHERE id=?1", params![id])
            .unwrap_or(0);
        if n == 0 {
            return Err((StatusCode::NOT_FOUND, Json(json!({ "error": "not found" }))));
        }
    }
    Ok(Json(json!({ "ok": true })))
}

/// Send a test notification through one webhook.
async fn test_webhook(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<WebhookTest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let hook: Option<Webhook> = {
        let conn = state.lock().unwrap();
        conn.query_row("SELECT * FROM webhooks WHERE id=?1", params![id], |r| {
            webhook_from_row(r)
        })
        .ok()
    };
    let Some(hook) = hook else {
        return Err((StatusCode::NOT_FOUND, Json(json!({ "error": "not found" }))));
    };
    let msg = body.message.clone();
    let res = tokio::task::spawn_blocking(move || {
        webhooks::notify(&[hook], Event::BatchCompleted, "Test notification", &msg)
    })
    .await
    .unwrap_or_default();
    let ok = matches!(res.first(), Some((_, Ok(()))));
    let detail = res
        .first()
        .map(|(_, r)| match r {
            Ok(()) => "delivered".into(),
            Err(e) => e.clone(),
        })
        .unwrap_or_else(|| "no matching subscription".into());
    {
        let conn = state.lock().unwrap();
        let _ = conn.execute(
            "UPDATE webhooks SET last_status=?2, last_sent_at=?3 WHERE id=?1",
            params![id, detail.clone(), now_ms()],
        );
    }
    Ok(Json(json!({ "ok": ok, "detail": detail })))
}

// ---------- machine ids ----------

async fn list_machine_ids(State(state): State<AppState>) -> Json<Value> {
    let conn = state.lock().unwrap();
    let mut stmt = conn
        .prepare("SELECT * FROM machine_ids ORDER BY created_at")
        .expect("prepare");
    let ids: Vec<MachineId> = stmt
        .query_map([], machine_id_from_row)
        .expect("query")
        .filter_map(|r| r.ok())
        .collect();
    Json(json!({ "machineIds": ids }))
}

async fn create_machine_id(
    State(state): State<AppState>,
    Json(body): Json<NewMachineId>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let value = body
        .value
        .clone()
        .unwrap_or_else(proxy_pool::generate_machine_id);
    let id = uuid::Uuid::new_v4().to_string();
    {
        let conn = state.lock().unwrap();
        conn.execute(
            "INSERT INTO machine_ids(id, value, account_id, label, created_at) VALUES(?1,?2,?3,?4,?5)",
            params![id, value, body.bind_account_id, body.label, now_ms()],
        )
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))))?;
        if let Some(acc) = &body.bind_account_id {
            conn.execute(
                "UPDATE accounts SET machine_id=?2 WHERE id=?1",
                params![acc, value],
            )
            .map_err(|e| {
                (
                    StatusCode::INTERNAL_SERVER_ERROR,
                    Json(json!({ "error": e.to_string() })),
                )
            })?;
        }
    }
    log_event(&state, "info", "machineid.add", None, "added machine id");
    Ok(Json(json!({ "id": id, "value": value })))
}

async fn delete_machine_id(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    {
        let conn = state.lock().unwrap();
        let n = conn
            .execute("DELETE FROM machine_ids WHERE id=?1", params![id])
            .unwrap_or(0);
        if n == 0 {
            return Err((StatusCode::NOT_FOUND, Json(json!({ "error": "not found" }))));
        }
    }
    Ok(Json(json!({ "ok": true })))
}

// ---------- tasks (task center) ----------

async fn list_tasks(State(state): State<AppState>) -> Json<Value> {
    let conn = state.lock().unwrap();
    let mut stmt = conn
        .prepare("SELECT * FROM tasks ORDER BY updated_at DESC LIMIT 50")
        .expect("prepare");
    let tasks: Vec<Task> = stmt
        .query_map([], task_from_row)
        .expect("query")
        .filter_map(|r| r.ok())
        .collect();
    Json(json!({ "tasks": tasks }))
}

// ---------- diagnostics ----------

async fn run_diagnostics(State(state): State<AppState>) -> Json<Value> {
    let (accounts, proxies) = {
        let conn = state.lock().unwrap();
        let mut stmt = conn.prepare("SELECT * FROM accounts").expect("prepare");
        let accs: Vec<Account> = stmt
            .query_map([], |row| account_with_tags(&conn, row))
            .expect("query")
            .filter_map(|r| r.ok())
            .collect();
        let mut stmt = conn.prepare("SELECT * FROM proxies").expect("prepare");
        let prxs: Vec<Proxy> = stmt
            .query_map([], proxy_from_row)
            .expect("query")
            .filter_map(|r| r.ok())
            .collect();
        (accs, prxs)
    };

    let mut checks: Vec<DiagResult> = Vec::new();

    // 1. network reachability to app.devin.ai (direct)
    let net = tokio::task::spawn_blocking(|| {
        let t0 = std::time::Instant::now();
        let client = reqwest::blocking::Client::builder()
            .timeout(std::time::Duration::from_secs(10))
            .build()
            .expect("client");
        match client.get("https://app.devin.ai/").send() {
            Ok(r) => (
                r.status().is_success(),
                t0.elapsed().as_millis() as u64,
                format!("HTTP {}", r.status()),
            ),
            Err(e) => (false, 0, e.to_string()),
        }
    })
    .await
    .unwrap_or((false, 0, "join error".into()));
    checks.push(DiagResult {
        name: "network".into(),
        ok: net.0,
        latency_ms: if net.0 { Some(net.1) } else { None },
        detail: net.2,
    });

    // 2. API endpoint reachability (401 = reachable and auth-gated)
    let api = tokio::task::spawn_blocking(|| {
        let client = reqwest::blocking::Client::builder()
            .timeout(std::time::Duration::from_secs(10))
            .build()
            .expect("client");
        match client
            .get("https://app.devin.ai/api/billing/subscription")
            .send()
        {
            Ok(r) => (r.status().as_u16() == 401, "reachable (auth-gated)".into()),
            Err(e) => (false, e.to_string()),
        }
    })
    .await
    .unwrap_or((false, "join error".into()));
    checks.push(DiagResult {
        name: "devin-api".into(),
        ok: api.0,
        latency_ms: None,
        detail: api.1,
    });

    // 3. local database
    let db_ok = {
        let conn = state.lock().unwrap();
        conn.query_row("SELECT COUNT(1) FROM accounts", [], |r| r.get::<_, i64>(0))
            .is_ok()
    };
    checks.push(DiagResult {
        name: "sqlite".into(),
        ok: db_ok,
        latency_ms: None,
        detail: "accounts table readable".into(),
    });

    // 4. per-account session spot check (first active)
    let candidate = accounts.iter().find(|a| a.is_active);
    if let Some(acc) = candidate {
        let cookie = acc.session_token.clone().unwrap_or_default();
        let email = acc.email.clone();
        let res = tokio::task::spawn_blocking(move || {
            devin_api::fetch_subscription(&cookie, None)
                .map(|_| ())
                .map_err(|e| e.to_string())
        })
        .await
        .unwrap_or(Err("join error".into()));
        let (ok, detail) = match res {
            Ok(()) => (true, format!("{email}: session valid")),
            Err(e) => (false, format!("{email}: {e}")),
        };
        checks.push(DiagResult {
            name: "session".into(),
            ok,
            latency_ms: None,
            detail,
        });
    }

    // 5. webhook config present
    let hooks = {
        let conn = state.lock().unwrap();
        list_webhook_rows(&conn)
    };
    checks.push(DiagResult {
        name: "webhooks".into(),
        ok: true,
        latency_ms: None,
        detail: format!("{} configured", hooks.len()),
    });

    // 6. proxies summary
    let alive = proxies.iter().filter(|p| p.status == "alive").count();
    checks.push(DiagResult {
        name: "proxies".into(),
        ok: true,
        latency_ms: None,
        detail: format!("{} proxies, {} alive", proxies.len(), alive),
    });

    let overall = checks.iter().all(|c| c.ok);
    log_event(
        &state,
        if overall { "info" } else { "warn" },
        "diagnose",
        None,
        "diagnostics run",
    );
    Json(json!({ "overallOk": overall, "checks": checks }))
}

// ---------- config export/import (with AES-GCM option) ----------

#[derive(Deserialize, Default)]
#[serde(rename_all = "camelCase")]
struct ExportQuery {
    passphrase: Option<String>,
}

async fn export_accounts(
    State(state): State<AppState>,
    Query(q): Query<ExportQuery>,
) -> Json<Value> {
    let (accounts, groups, tags, proxies, hooks) = {
        let conn = state.lock().unwrap();
        let mut stmt = conn
            .prepare("SELECT * FROM accounts ORDER BY created_at")
            .expect("prepare");
        let accounts: Vec<Account> = stmt
            .query_map([], |row| account_with_tags(&conn, row))
            .expect("query")
            .filter_map(|r| r.ok())
            .collect();
        let mut stmt = conn
            .prepare("SELECT * FROM groups ORDER BY sort_order")
            .expect("prepare");
        let groups: Vec<Group> = stmt
            .query_map([], group_from_row)
            .expect("query")
            .filter_map(|r| r.ok())
            .collect();
        let mut stmt = conn
            .prepare("SELECT * FROM tags ORDER BY name")
            .expect("prepare");
        let tags: Vec<Tag> = stmt
            .query_map([], tag_from_row)
            .expect("query")
            .filter_map(|r| r.ok())
            .collect();
        let mut stmt = conn
            .prepare("SELECT * FROM proxies ORDER BY created_at")
            .expect("prepare");
        let proxies: Vec<Proxy> = stmt
            .query_map([], proxy_from_row)
            .expect("query")
            .filter_map(|r| r.ok())
            .collect();
        let hooks = list_webhook_rows(&conn);
        (accounts, groups, tags, proxies, hooks)
    };
    let payload = json!({
        "version": "2",
        "exportedAt": now_ms(),
        "accounts": accounts,
        "groups": groups,
        "tags": tags,
        "proxies": proxies,
        "webhooks": hooks,
    });
    match q.passphrase {
        Some(p) if !p.is_empty() => {
            let plain = serde_json::to_vec(&payload).unwrap();
            match crypto::encrypt(&plain, &p) {
                Ok(blob) => Json(json!({
                    "encrypted": true,
                    "data": crate::b64_encode(&blob),
                })),
                Err(e) => Json(json!({ "encrypted": true, "error": e })),
            }
        }
        _ => Json(payload),
    }
}

async fn import_accounts(State(state): State<AppState>, Json(body): Json<Value>) -> Json<Value> {
    let items = body
        .pointer("/accounts")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();
    let mut ok = 0;
    let mut failed = 0;
    let mut errors: Vec<String> = Vec::new();
    for (i, item) in items.iter().enumerate() {
        let email = item
            .get("email")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if email.is_empty() {
            failed += 1;
            errors.push(format!("#{}: missing email", i + 1));
            continue;
        }
        let id = uuid::Uuid::new_v4().to_string();
        let conn_result = {
            let conn = state.lock().unwrap();
            conn.execute(
                "INSERT INTO accounts(id, email, nickname, session_token, session_user_id, group_id, proxy_id, created_at, updated_at)
                 VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?8)",
                params![
                    id,
                    email,
                    item.get("nickname").and_then(|v| v.as_str()),
                    item.get("sessionToken").and_then(|v| v.as_str()),
                    item.get("sessionUserId").and_then(|v| v.as_str()),
                    item.get("groupId").and_then(|v| v.as_str()),
                    item.get("proxyId").and_then(|v| v.as_str()),
                    now_ms()
                ],
            )
        };
        match conn_result {
            Ok(_) => {
                if let Some(tags) = item.get("tags").and_then(|v| v.as_array()) {
                    let tag_ids: Vec<String> = tags
                        .iter()
                        .filter_map(|t| t.as_str().map(|s| s.to_string()))
                        .collect();
                    let conn = state.lock().unwrap();
                    let _ = set_account_tags(&conn, &id, &tag_ids);
                }
                ok += 1;
            }
            Err(e) => {
                failed += 1;
                errors.push(format!("#{}: {}", i + 1, e));
            }
        }
    }
    log_event(
        &state,
        "info",
        "import",
        None,
        &format!("imported {ok} accounts, {failed} failed"),
    );
    Json(json!({ "success": ok, "failed": failed, "errors": errors }))
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ImportConfigBody {
    data: String,
    passphrase: Option<String>,
}

/// Full config import (JSON or encrypted blob) — merges groups/tags/proxies/webhooks/accounts.
async fn import_config(
    State(state): State<AppState>,
    Json(body): Json<ImportConfigBody>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let raw = body.data.trim();
    if raw.is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "data is required" })),
        ));
    }
    let payload: Value = if raw.starts_with('{') {
        serde_json::from_str(raw).map_err(|e| {
            (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": format!("invalid JSON: {e}") })),
            )
        })?
    } else {
        let blob = crate::b64_decode(raw).map_err(|e| {
            (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": format!("invalid base64: {e}") })),
            )
        })?;
        let passphrase = body.passphrase.clone().ok_or((
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "passphrase required for encrypted import" })),
        ))?;
        let plain = crypto::decrypt(&blob, &passphrase)
            .map_err(|e| (StatusCode::BAD_REQUEST, Json(json!({ "error": e }))))?;
        serde_json::from_slice(&plain).map_err(|e| {
            (
                StatusCode::BAD_REQUEST,
                Json(json!({ "error": format!("invalid decrypted JSON: {e}") })),
            )
        })?
    };

    let mut counts = json!({});
    let conn = state.lock().unwrap();
    if let Some(accs) = payload.get("accounts").and_then(|v| v.as_array()) {
        let mut n = 0;
        for a in accs {
            let email = a
                .get("email")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            if email.is_empty() {
                continue;
            }
            let id = uuid::Uuid::new_v4().to_string();
            let token = a
                .get("sessionToken")
                .and_then(|v| v.as_str())
                .map(devin_api::normalize_session_token);
            let _ = conn.execute(
                "INSERT OR IGNORE INTO accounts(id, email, nickname, session_token, status, group_id, proxy_id, plan, plan_title, acu_used, acu_limit, days_remaining, created_at, updated_at)
                 VALUES(?1,?2,?3,?4,'unknown',?5,?6,?7,?8,?9,?10,?11,?12,?12)",
                params![
                    id, email,
                    a.get("nickname").and_then(|v| v.as_str()),
                    token,
                    a.get("groupId").and_then(|v| v.as_str()),
                    a.get("proxyId").and_then(|v| v.as_str()),
                    a.get("plan").and_then(|v| v.as_str()).unwrap_or("Free"),
                    a.get("planTitle").and_then(|v| v.as_str()),
                    a.get("acuUsed").and_then(|v| v.as_f64()).unwrap_or(0.0),
                    a.get("acuLimit").and_then(|v| v.as_f64()).unwrap_or(0.0),
                    a.get("daysRemaining").and_then(|v| v.as_i64()),
                    now_ms()
                ],
            );
            n += 1;
        }
        counts["accounts"] = json!(n);
    }
    if let Some(gs) = payload.get("groups").and_then(|v| v.as_array()) {
        for g in gs {
            let _ = conn.execute(
                "INSERT OR IGNORE INTO groups(id, name, description, color, sort_order, created_at) VALUES(?1,?2,?3,?4,?5,?6)",
                params![
                    g.get("id").and_then(|v| v.as_str()).unwrap_or(&uuid::Uuid::new_v4().to_string()),
                    g.get("name").and_then(|v| v.as_str()).unwrap_or("group"),
                    g.get("description").and_then(|v| v.as_str()),
                    g.get("color").and_then(|v| v.as_str()),
                    g.get("sortOrder").and_then(|v| v.as_i64()).unwrap_or(0),
                    now_ms()
                ],
            );
        }
        counts["groups"] = json!(gs.len());
    }
    if let Some(ts) = payload.get("tags").and_then(|v| v.as_array()) {
        for t in ts {
            let _ = conn.execute(
                "INSERT OR IGNORE INTO tags(id, name, color) VALUES(?1,?2,?3)",
                params![
                    t.get("id")
                        .and_then(|v| v.as_str())
                        .unwrap_or(&uuid::Uuid::new_v4().to_string()),
                    t.get("name").and_then(|v| v.as_str()).unwrap_or("tag"),
                    t.get("color").and_then(|v| v.as_str()).unwrap_or("#5B8CFF"),
                ],
            );
        }
        counts["tags"] = json!(ts.len());
    }
    if let Some(ps) = payload.get("proxies").and_then(|v| v.as_array()) {
        for p in ps {
            let _ = conn.execute(
                "INSERT OR IGNORE INTO proxies(id, label, protocol, host, port, username, password, enabled, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                params![
                    p.get("id").and_then(|v| v.as_str()).unwrap_or(&uuid::Uuid::new_v4().to_string()),
                    p.get("label").and_then(|v| v.as_str()),
                    p.get("protocol").and_then(|v| v.as_str()).unwrap_or("http"),
                    p.get("host").and_then(|v| v.as_str()).unwrap_or("127.0.0.1"),
                    p.get("port").and_then(|v| v.as_i64()).unwrap_or(8080),
                    p.get("username").and_then(|v| v.as_str()),
                    p.get("password").and_then(|v| v.as_str()),
                    p.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true) as i64,
                    now_ms()
                ],
            );
        }
        counts["proxies"] = json!(ps.len());
    }
    if let Some(ws) = payload.get("webhooks").and_then(|v| v.as_array()) {
        for w in ws {
            let events_val = w.get("events").cloned().unwrap_or_else(|| json!([]));
            let events = serde_json::to_string(&events_val).unwrap_or_else(|_| "[]".into());
            let _ = conn.execute(
                "INSERT OR IGNORE INTO webhooks(id, kind, url, label, enabled, telegram_chat_id, custom_template, events, created_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9)",
                params![
                    w.get("id").and_then(|v| v.as_str()).unwrap_or(&uuid::Uuid::new_v4().to_string()),
                    w.get("kind").and_then(|v| v.as_str()).unwrap_or("custom"),
                    w.get("url").and_then(|v| v.as_str()).unwrap_or(""),
                    w.get("label").and_then(|v| v.as_str()),
                    w.get("enabled").and_then(|v| v.as_bool()).unwrap_or(true) as i64,
                    w.get("telegramChatId").and_then(|v| v.as_str()),
                    w.get("customTemplate").and_then(|v| v.as_str()),
                    events,
                    now_ms()
                ],
            );
        }
        counts["webhooks"] = json!(ws.len());
    }
    drop(conn);
    log_event(&state, "info", "config.import", None, "config imported");
    Ok(Json(json!({ "ok": true, "counts": counts })))
}

// ---------- groups / tags / activity / settings ----------

async fn list_groups(State(state): State<AppState>) -> Json<Value> {
    let conn = state.lock().unwrap();
    let mut stmt = conn
        .prepare("SELECT * FROM groups ORDER BY sort_order, created_at")
        .expect("prepare");
    let groups: Vec<Group> = stmt
        .query_map([], group_from_row)
        .expect("query")
        .filter_map(|r| r.ok())
        .collect();
    Json(json!({ "groups": groups }))
}

async fn create_group(
    State(state): State<AppState>,
    Json(body): Json<NewGroup>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let id = uuid::Uuid::new_v4().to_string();
    {
        let conn = state.lock().unwrap();
        conn.execute(
            "INSERT INTO groups(id, name, description, color, sort_order, created_at) VALUES(?1,?2,?3,?4,?5,?6)",
            params![id, body.name.trim(), body.description, body.color, body.sort_order.unwrap_or(0), now_ms()],
        )
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({ "error": e.to_string() }))))?;
    }
    log_event(
        &state,
        "info",
        "group.create",
        None,
        &format!("created group {}", body.name),
    );
    Ok(Json(json!({ "id": id })))
}

async fn update_group(
    State(state): State<AppState>,
    Path(id): Path<String>,
    Json(body): Json<NewGroup>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    {
        let conn = state.lock().unwrap();
        let n = conn
            .execute(
                "UPDATE groups SET name=?2, description=COALESCE(?3, description), color=COALESCE(?4, color), sort_order=COALESCE(?5, sort_order) WHERE id=?1",
                params![id, body.name, body.description, body.color, body.sort_order],
            )
            .unwrap_or(0);
        if n == 0 {
            return Err((StatusCode::NOT_FOUND, Json(json!({ "error": "not found" }))));
        }
    }
    Ok(Json(json!({ "ok": true })))
}

async fn delete_group(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    {
        let conn = state.lock().unwrap();
        let n = conn
            .execute("DELETE FROM groups WHERE id=?1", params![id])
            .unwrap_or(0);
        if n == 0 {
            return Err((StatusCode::NOT_FOUND, Json(json!({ "error": "not found" }))));
        }
    }
    Ok(Json(json!({ "ok": true })))
}

async fn list_tags(State(state): State<AppState>) -> Json<Value> {
    let conn = state.lock().unwrap();
    let mut stmt = conn
        .prepare("SELECT * FROM tags ORDER BY name")
        .expect("prepare");
    let tags: Vec<Tag> = stmt
        .query_map([], tag_from_row)
        .expect("query")
        .filter_map(|r| r.ok())
        .collect();
    Json(json!({ "tags": tags }))
}

async fn create_tag(
    State(state): State<AppState>,
    Json(body): Json<NewTag>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let id = uuid::Uuid::new_v4().to_string();
    {
        let conn = state.lock().unwrap();
        conn.execute(
            "INSERT INTO tags(id, name, color) VALUES(?1,?2,?3)",
            params![id, body.name.trim(), body.color],
        )
        .map_err(|e| {
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({ "error": e.to_string() })),
            )
        })?;
    }
    log_event(
        &state,
        "info",
        "tag.create",
        None,
        &format!("created tag {}", body.name),
    );
    Ok(Json(json!({ "id": id })))
}

async fn delete_tag(
    State(state): State<AppState>,
    Path(id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    {
        let conn = state.lock().unwrap();
        let n = conn
            .execute("DELETE FROM tags WHERE id=?1", params![id])
            .unwrap_or(0);
        if n == 0 {
            return Err((StatusCode::NOT_FOUND, Json(json!({ "error": "not found" }))));
        }
    }
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
struct ActivityQuery {
    limit: Option<i64>,
    event: Option<String>,
    level: Option<String>,
    /// free-text search across message and event
    q: Option<String>,
}

async fn list_activity(
    State(state): State<AppState>,
    Query(q): Query<ActivityQuery>,
) -> Json<Value> {
    let conn = state.lock().unwrap();
    let limit = q.limit.unwrap_or(200).min(1000);
    // q matches message or event, case-insensitive LIKE
    let like = q.q.as_ref().map(|s| format!("%{}%", s.trim()));
    let mut stmt = conn
        .prepare(
            "SELECT * FROM activity_log
             WHERE (?1 IS NULL OR event=?1)
               AND (?2 IS NULL OR level=?2)
               AND (?3 IS NULL OR message LIKE ?3 ESCAPE '\\' OR event LIKE ?3 ESCAPE '\\')
             ORDER BY id DESC LIMIT ?4",
        )
        .expect("prepare");
    let entries: Vec<ActivityEntry> = stmt
        .query_map(params![q.event, q.level, like, limit], |r| {
            Ok(ActivityEntry {
                id: r.get("id")?,
                ts: r.get("ts")?,
                level: r.get("level")?,
                event: r.get("event")?,
                account_id: r.get("account_id")?,
                message: r.get("message")?,
            })
        })
        .expect("query")
        .filter_map(|r| r.ok())
        .collect();
    Json(json!({ "activity": entries }))
}

async fn clear_activity(State(state): State<AppState>) -> Json<Value> {
    {
        let conn = state.lock().unwrap();
        let _ = conn.execute("DELETE FROM activity_log", []);
    }
    Json(json!({ "ok": true }))
}

async fn get_settings(State(state): State<AppState>) -> Json<Value> {
    let conn = state.lock().unwrap();
    let mut stmt = conn
        .prepare("SELECT key, value FROM settings")
        .expect("prepare");
    let map: serde_json::Map<String, Value> = stmt
        .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))
        .expect("query")
        .filter_map(|r| r.ok())
        .map(|(k, v)| {
            let parsed: Value = if v == "true" {
                json!(true)
            } else if v == "false" {
                json!(false)
            } else if let Ok(n) = v.parse::<i64>() {
                json!(n)
            } else {
                json!(v)
            };
            (k, parsed)
        })
        .collect();
    Json(Value::Object(map))
}

async fn update_settings(State(state): State<AppState>, Json(body): Json<Value>) -> Json<Value> {
    if let Value::Object(map) = body {
        let conn = state.lock().unwrap();
        for (k, v) in map {
            if k == "clearActivity" {
                continue; // UI trigger, not a setting
            }
            let raw = match &v {
                Value::String(s) => s.clone(),
                other => other.to_string(),
            };
            let _ = conn.execute(
                "INSERT INTO settings(key, value) VALUES(?1, ?2)
                 ON CONFLICT(key) DO UPDATE SET value=excluded.value",
                params![k, raw],
            );
        }
    }
    Json(json!({ "ok": true }))
}

// ---------- scheduler ----------

async fn scheduler_tick(State(state): State<AppState>) -> Json<Value> {
    run_scheduler_cycle(&state).await
}

/// One scheduler cycle: check all accounts, then auto-switch if the active
/// account is exhausted/expired and auto_switch is on.
pub async fn run_scheduler_cycle(state: &AppState) -> Json<Value> {
    let (enabled, auto_switch, check_secs): (bool, bool, i64) = {
        let conn = state.lock().unwrap();
        let g = |k: &str| -> Option<String> {
            conn.query_row("SELECT value FROM settings WHERE key=?1", params![k], |r| {
                r.get(0)
            })
            .ok()
        };
        (
            g("scheduler_enabled").map(|v| v == "true").unwrap_or(false),
            g("auto_switch").map(|v| v == "true").unwrap_or(false),
            g("check_interval_secs")
                .and_then(|v| v.parse().ok())
                .unwrap_or(0),
        )
    };
    let mut checked = 0;
    let mut switched: Option<String> = None;
    if enabled || check_secs >= 60 {
        let ids: Vec<String> = {
            let conn = state.lock().unwrap();
            let mut stmt = conn.prepare("SELECT id FROM accounts").expect("prepare");
            stmt.query_map([], |r| r.get::<_, String>(0))
                .map(|rows| rows.filter_map(|r| r.ok()).collect())
                .unwrap_or_default()
        };
        for id in &ids {
            let _ = check_account(State(state.clone()), Path(id.clone())).await;
            checked += 1;
        }

        if auto_switch {
            let need_switch: Option<(String, String)> = {
                let conn = state.lock().unwrap();
                conn.query_row(
                    "SELECT id, status FROM accounts WHERE is_active=1 AND (status IN ('expired','error') OR (acu_limit > 0 AND acu_used/acu_limit >= 0.95))",
                    [],
                    |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
                )
                .ok()
            };
            if let Some((old_id, status)) = need_switch {
                let next: Option<String> = {
                    let conn = state.lock().unwrap();
                    conn.query_row(
                        "SELECT id FROM accounts WHERE status='active' AND (acu_limit=0 OR acu_used/acu_limit < 0.95) ORDER BY (acu_limit-acu_used) DESC LIMIT 1",
                        [],
                        |r| r.get::<_, String>(0),
                    )
                    .ok()
                };
                if let Some(next_id) = next {
                    let _ = switch_account(State(state.clone()), Path(next_id.clone())).await;
                    log_event(
                        state,
                        "info",
                        "scheduler.autoswitch",
                        Some(&next_id),
                        &format!("auto-switched from {old_id} ({status})"),
                    );
                    switched = Some(next_id);
                }
            }
        }
    }
    Json(json!({ "ok": true, "checked": checked, "switchedTo": switched }))
}

// ---------- routes ----------

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/api/accounts", get(list_accounts).post(create_account))
        .route("/api/accounts/import", post(import_accounts))
        .route("/api/accounts/export", get(export_accounts))
        .route("/api/accounts/config-import", post(import_config))
        .route("/api/accounts/check-all", post(check_all_accounts))
        .route("/api/accounts/login-capture", post(login_capture))
        .route("/api/accounts/batch-login", post(batch_login_capture))
        .route("/api/stats", get(account_stats))
        .route(
            "/api/accounts/{id}",
            get(get_account).put(update_account).delete(delete_account),
        )
        .route("/api/accounts/{id}/switch", post(switch_account))
        .route("/api/accounts/{id}/check", post(check_account))
        .route("/api/groups", get(list_groups).post(create_group))
        .route("/api/groups/{id}", put(update_group).delete(delete_group))
        .route("/api/tags", get(list_tags).post(create_tag))
        .route("/api/tags/{id}", delete(delete_tag))
        .route("/api/activity", get(list_activity).delete(clear_activity))
        .route("/api/settings", get(get_settings).put(update_settings))
        .route("/api/proxies", get(list_proxies).post(create_proxy))
        .route("/api/proxies/pick", get(pick_proxy))
        .route("/api/proxies/check-all", post(check_all_proxies))
        .route("/api/proxies/{id}", delete(delete_proxy))
        .route("/api/proxies/{id}/check", post(check_proxy))
        .route("/api/webhooks", get(list_webhooks).post(create_webhook))
        .route("/api/webhooks/{id}", delete(delete_webhook))
        .route("/api/webhooks/{id}/test", post(test_webhook))
        .route(
            "/api/machine-ids",
            get(list_machine_ids).post(create_machine_id),
        )
        .route("/api/machine-ids/{id}", delete(delete_machine_id))
        .route("/api/tasks", get(list_tasks))
        .route("/api/diagnostics", post(run_diagnostics))
        .route("/api/scheduler/tick", post(scheduler_tick))
}

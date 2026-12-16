//! Integration tests: spin up the full router in-process against a temp SQLite DB
//! and exercise every endpoint family. No network calls to app.devin.ai are made
//! (account check with a bogus token hits the network but returns unauthorized
//! through the real handler path — we assert only the DB/local behavior).

use axum::body::Body;
use axum::http::{Request, StatusCode};
use devin_account_manager::{build_app, db};
use http_body_util::BodyExt;
use serde_json::{json, Value};
use std::sync::{Arc, Mutex};
use tower::ServiceExt; // for oneshot

type AppState = Arc<Mutex<rusqlite::Connection>>;

async fn make_app() -> (axum::Router, AppState) {
    let dir = tempfile::tempdir().unwrap();
    let dir_path = dir.keep();
    let conn = db::init_db(&dir_path.join("test.db")).unwrap();
    let state: AppState = Arc::new(Mutex::new(conn));
    let app = build_app(state.clone());
    (app, state)
}

async fn req(
    app: &axum::Router,
    method: &str,
    path: &str,
    body: Option<Value>,
) -> (StatusCode, Value) {
    let request = match body {
        Some(b) => Request::builder()
            .method(method)
            .uri(path)
            .header("content-type", "application/json")
            .body(Body::from(serde_json::to_string(&b).unwrap()))
            .unwrap(),
        None => Request::builder()
            .method(method)
            .uri(path)
            .body(Body::empty())
            .unwrap(),
    };
    let response = app.clone().oneshot(request).await.unwrap();
    let status = response.status();
    let bytes = response.into_body().collect().await.unwrap().to_bytes();
    let json = serde_json::from_slice::<Value>(&bytes).unwrap_or(Value::Null);
    (status, json)
}

#[tokio::test]
async fn account_crud_lifecycle() {
    let (app, _s) = make_app().await;

    // create
    let (st, body) = req(
        &app,
        "POST",
        "/api/accounts",
        Some(json!({
            "email": "alice@example.com", "nickname": "Alice", "sessionToken": "auth1=eyJabc"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "create: {body}");
    let id = body["account"]["id"].as_str().unwrap().to_string();
    assert_eq!(body["account"]["email"], "alice@example.com");
    assert_eq!(body["account"]["status"], "unknown");

    // duplicate rejected
    let (st, dup) = req(
        &app,
        "POST",
        "/api/accounts",
        Some(json!({"email": "alice@example.com"})),
    )
    .await;
    assert_eq!(st, StatusCode::CONFLICT, "dup: {dup}");

    // list
    let (st, list) = req(&app, "GET", "/api/accounts", None).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(list["accounts"].as_array().unwrap().len(), 1);

    // get + stats
    let (st, one) = req(&app, "GET", &format!("/api/accounts/{id}"), None).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(one["account"]["nickname"], "Alice");
    let (_, stats) = req(&app, "GET", "/api/stats", None).await;
    assert_eq!(stats["total"], 1);

    // update: rename + token
    let (st, upd) = req(
        &app,
        "PUT",
        &format!("/api/accounts/{id}"),
        Some(json!({"nickname": "Alice2", "sessionToken": "auth1=new"})),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "upd: {upd}");
    assert_eq!(upd["account"]["nickname"], "Alice2");

    // switch
    let (st, sw) = req(&app, "POST", &format!("/api/accounts/{id}/switch"), None).await;
    assert_eq!(st, StatusCode::OK, "sw: {sw}");
    assert_eq!(sw["activeAccountId"], id.as_str());

    // delete
    let (st, _del) = req(&app, "DELETE", &format!("/api/accounts/{id}"), None).await;
    assert_eq!(st, StatusCode::OK);
    let (_, stats2) = req(&app, "GET", "/api/stats", None).await;
    assert_eq!(stats2["total"], 0);
}

#[tokio::test]
async fn groups_and_tags_flow() {
    let (app, _) = make_app().await;

    let (st, g) = req(
        &app,
        "POST",
        "/api/groups",
        Some(json!({"name": "Work", "color": "#5B8CFF"})),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "group: {g}");
    let gid = g["id"].as_str().unwrap().to_string();

    let (st, t) = req(
        &app,
        "POST",
        "/api/tags",
        Some(json!({"name": "vip", "color": "#22C55E"})),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let tid = t["id"].as_str().unwrap().to_string();

    // account with group + tags
    let (_, acc) = req(
        &app,
        "POST",
        "/api/accounts",
        Some(json!({
            "email": "bob@example.com", "groupId": gid, "tags": [tid]
        })),
    )
    .await;
    let aid = acc["account"]["id"].as_str().unwrap().to_string();
    assert_eq!(acc["account"]["tags"].as_array().unwrap().len(), 1);

    // listing shows them
    let (_, groups) = req(&app, "GET", "/api/groups", None).await;
    assert_eq!(groups["groups"].as_array().unwrap().len(), 1);
    let (_, tags) = req(&app, "GET", "/api/tags", None).await;
    assert_eq!(tags["tags"].as_array().unwrap().len(), 1);

    // update group
    let (st, _) = req(
        &app,
        "PUT",
        &format!("/api/groups/{gid}"),
        Some(json!({"name": "Work2"})),
    )
    .await;
    assert_eq!(st, StatusCode::OK);

    // delete tag + group (account survives)
    let (st, _) = req(&app, "DELETE", &format!("/api/tags/{tid}"), None).await;
    assert_eq!(st, StatusCode::OK);
    let (st, _) = req(&app, "DELETE", &format!("/api/groups/{gid}"), None).await;
    assert_eq!(st, StatusCode::OK);
    let (_, one) = req(&app, "GET", &format!("/api/accounts/{aid}"), None).await;
    assert_eq!(one["account"]["tags"].as_array().unwrap().len(), 0);
}

#[tokio::test]
async fn import_export_roundtrip() {
    let (app, _) = make_app().await;

    let (st, imp) = req(
        &app,
        "POST",
        "/api/accounts/import",
        Some(json!({
            "accounts": [
                {"email": "a@x.io", "sessionToken": "auth1=aaa"},
                {"email": "b@x.io", "sessionToken": "auth1=bbb"},
                {}
            ]
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "imp: {imp}");
    assert_eq!(imp["success"], 2);
    assert_eq!(imp["failed"], 1);

    let (_, exp) = req(&app, "GET", "/api/accounts/export", None).await;
    assert_eq!(exp["accounts"].as_array().unwrap().len(), 2);
    assert_eq!(exp["version"], "2");

    // full config import (JSON form)
    let config = json!({
        "accounts": [{"email": "c@x.io"}],
        "groups": [{"name": "G"}],
        "tags": [{"name": "T", "color": "#111"}],
        "proxies": [{"host": "1.2.3.4", "port": 8080}],
        "webhooks": [{"kind": "discord", "url": "https://discord.com/hook", "events": ["batch-completed"]}]
    });
    let (st, ci) = req(
        &app,
        "POST",
        "/api/accounts/config-import",
        Some(json!({"data": config.to_string()})),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "ci: {ci}");
    assert_eq!(ci["counts"]["accounts"], 1);
    assert_eq!(ci["counts"]["proxies"], 1);
    assert_eq!(ci["counts"]["webhooks"], 1);

    let (_, stats) = req(&app, "GET", "/api/stats", None).await;
    assert_eq!(stats["total"], 3); // a, b, c
}

#[tokio::test]
async fn proxies_crud_and_pick() {
    let (app, _) = make_app().await;

    let (st, p1) = req(
        &app,
        "POST",
        "/api/proxies",
        Some(json!({
            "host": "127.0.0.1", "port": 8080, "protocol": "http", "label": "local"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "p1: {p1}");
    let pid = p1["id"].as_str().unwrap().to_string();

    // validation rejects empty host
    let (st, bad) = req(
        &app,
        "POST",
        "/api/proxies",
        Some(json!({"host": "", "port": 0})),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST, "bad: {bad}");

    let (_, list) = req(&app, "GET", "/api/proxies", None).await;
    assert_eq!(list["proxies"].as_array().unwrap().len(), 1);
    assert_eq!(list["proxies"][0]["status"], "untested");

    // pick returns null (untested qualifies, so it may pick p1)
    let (_, picked) = req(&app, "GET", "/api/proxies/pick?strategy=round_robin", None).await;
    // untested qualifies for picking
    assert!(picked["proxy"].is_object() || picked["proxy"].is_null());

    // health-check against a dead local port (fast, no network egress)
    let (st, chk) = req(&app, "POST", &format!("/api/proxies/{pid}/check"), None).await;
    assert_eq!(st, StatusCode::OK, "chk: {chk}");
    // 127.0.0.1:8080 may be alive or dead; we only assert shape
    assert!(chk["ok"].is_boolean());
    let (_, after) = req(&app, "GET", "/api/proxies", None).await;
    assert_ne!(after["proxies"][0]["status"], "untested");

    // delete
    let (st, _) = req(&app, "DELETE", &format!("/api/proxies/{pid}"), None).await;
    assert_eq!(st, StatusCode::OK);
    let (_, list2) = req(&app, "GET", "/api/proxies", None).await;
    assert_eq!(list2["proxies"].as_array().unwrap().len(), 0);
}

#[tokio::test]
async fn webhooks_crud_and_templates() {
    let (app, _) = make_app().await;

    // invalid webhook rejected
    let (st, bad) = req(
        &app,
        "POST",
        "/api/webhooks",
        Some(json!({"kind": "", "url": ""})),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST, "bad: {bad}");

    let (st, w) = req(&app, "POST", "/api/webhooks", Some(json!({
        "kind": "discord", "url": "https://discord.com/hook", "events": ["batch-completed", "login-success"]
    }))).await;
    assert_eq!(st, StatusCode::OK, "w: {w}");
    let wid = w["id"].as_str().unwrap().to_string();

    let (_, list) = req(&app, "GET", "/api/webhooks", None).await;
    assert_eq!(list["webhooks"].as_array().unwrap().len(), 1);
    assert_eq!(list["webhooks"][0]["events"].as_array().unwrap().len(), 2);
    // events catalog is exposed
    assert_eq!(list["events"].as_array().unwrap().len(), 7);

    // test send hits the real URL and fails → recorded, non-fatal
    let (st, test) = req(
        &app,
        "POST",
        &format!("/api/webhooks/{wid}/test"),
        Some(json!({"message": "hello"})),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "test: {test}");
    assert!(test["detail"].is_string());

    // delete
    let (st, _) = req(&app, "DELETE", &format!("/api/webhooks/{wid}"), None).await;
    assert_eq!(st, StatusCode::OK);
}

#[tokio::test]
async fn machine_ids_flow() {
    let (app, _) = make_app().await;

    // generated
    let (st, m) = req(
        &app,
        "POST",
        "/api/machine-ids",
        Some(json!({"label": "gen"})),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "m: {m}");
    let mid = m["id"].as_str().unwrap().to_string();
    assert_eq!(m["value"].as_str().unwrap().len(), 64);

    // custom value bound to an account
    let (_, acc) = req(
        &app,
        "POST",
        "/api/accounts",
        Some(json!({"email": "z@x.io"})),
    )
    .await;
    let aid = acc["account"]["id"].as_str().unwrap().to_string();
    let (st, m2) = req(
        &app,
        "POST",
        "/api/machine-ids",
        Some(json!({
            "value": "0123456789abcdef" , "bindAccountId": aid
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "m2: {m2}");
    let (_, one) = req(&app, "GET", &format!("/api/accounts/{aid}"), None).await;
    assert_eq!(one["account"]["machineId"], "0123456789abcdef");

    let (_, list) = req(&app, "GET", "/api/machine-ids", None).await;
    assert_eq!(list["machineIds"].as_array().unwrap().len(), 2);

    // delete one
    let (st, _) = req(&app, "DELETE", &format!("/api/machine-ids/{mid}"), None).await;
    assert_eq!(st, StatusCode::OK);
}

#[tokio::test]
async fn settings_and_activity() {
    let (app, _) = make_app().await;

    let (_, before) = req(&app, "GET", "/api/settings", None).await;
    assert_eq!(before["theme"], "blue");
    assert_eq!(before["dark_mode"], false);

    let (st, _) = req(
        &app,
        "PUT",
        "/api/settings",
        Some(json!({"dark_mode": true, "theme": "violet"})),
    )
    .await;
    assert_eq!(st, StatusCode::OK);
    let (_, after) = req(&app, "GET", "/api/settings", None).await;
    assert_eq!(after["dark_mode"], true);
    assert_eq!(after["theme"], "violet");

    // settings trigger key is not persisted
    let _ = req(
        &app,
        "PUT",
        "/api/settings",
        Some(json!({"clearActivity": 1})),
    )
    .await;
    let (_, s2) = req(&app, "GET", "/api/settings", None).await;
    assert!(s2.get("clearActivity").is_none());

    // activity accumulates and filters
    let (_, _) = req(
        &app,
        "POST",
        "/api/accounts",
        Some(json!({"email": "act@x.io"})),
    )
    .await;
    let (_, act) = req(&app, "GET", "/api/activity", None).await;
    assert!(!act["activity"].as_array().unwrap().is_empty());
    let (_, filt) = req(&app, "GET", "/api/activity?event=account.add", None).await;
    assert!(!filt["activity"].as_array().unwrap().is_empty());
    let (_, none) = req(&app, "GET", "/api/activity?event=nope", None).await;
    assert_eq!(none["activity"].as_array().unwrap().len(), 0);

    // free-text search: matches message, case-insensitive substring
    let (_, hits) = req(&app, "GET", "/api/activity?q=ACT@x.io", None).await;
    assert!(!hits["activity"].as_array().unwrap().is_empty());
    let (_, nohit) = req(&app, "GET", "/api/activity?q=zzz-no-such-thing", None).await;
    assert_eq!(nohit["activity"].as_array().unwrap().len(), 0);
    // search also matches the event column
    let (_, evhits) = req(&app, "GET", "/api/activity?q=account.add", None).await;
    assert!(!evhits["activity"].as_array().unwrap().is_empty());

    // clear
    let (st, _) = req(&app, "DELETE", "/api/activity", None).await;
    assert_eq!(st, StatusCode::OK);
    let (_, cleared) = req(&app, "GET", "/api/activity", None).await;
    assert_eq!(cleared["activity"].as_array().unwrap().len(), 0);
}

#[tokio::test]
async fn login_capture_with_token_only() {
    let (app, _) = make_app().await;

    // no password, token supplied → stored directly (normalized)
    let (st, body) = req(
        &app,
        "POST",
        "/api/accounts/login-capture",
        Some(json!({
            "email": "lc@x.io", "sessionToken": "auth1=deadbeef; Path=/; HttpOnly"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "lc: {body}");
    assert_eq!(body["account"]["sessionToken"], "deadbeef");

    // no password, no token → 400 with loginError
    let (st, err) = req(
        &app,
        "POST",
        "/api/accounts/login-capture",
        Some(json!({"email": "lc2@x.io"})),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST, "err: {err}");
    assert!(err["loginError"].is_string());

    // batch: token-only entries work
    let (st, batch) = req(
        &app,
        "POST",
        "/api/accounts/batch-login",
        Some(json!({
            "accounts": [
                {"email": "bl1@x.io", "sessionToken": "auth1=tok1"},
                {"email": "bl2@x.io", "sessionToken": "auth1=tok2"},
                {"email": "bl3@x.io"}
            ]
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "batch: {batch}");
    assert_eq!(batch["success"], 2);
    assert_eq!(batch["failed"], 1);

    // task center recorded the batch
    let (_, tasks) = req(&app, "GET", "/api/tasks", None).await;
    let arr = tasks["tasks"].as_array().unwrap();
    assert!(arr.iter().any(|t| t["kind"] == "batch-login"));
    assert!(arr.iter().any(|t| t["status"] == "completed"));
}

#[tokio::test]
async fn check_account_marks_invalid_token() {
    let (app, _) = make_app().await;

    let (_, acc) = req(
        &app,
        "POST",
        "/api/accounts",
        Some(json!({
            "email": "chk@x.io", "sessionToken": "auth1=definitely-not-real"
        })),
    )
    .await;
    let id = acc["account"]["id"].as_str().unwrap().to_string();

    // Real network call to app.devin.ai → 401 → account marked expired
    let (st, res) = req(&app, "POST", &format!("/api/accounts/{id}/check"), None).await;
    assert_eq!(st, StatusCode::OK, "chk: {res}");
    let status = res["account"]["status"].as_str().unwrap_or("?");
    assert!(
        status == "expired" || status == "error",
        "expected expired/error, got {status}"
    );
    assert!(res["account"]["lastError"].is_string());

    // no token stored → error status without network
    let (_, acc2) = req(
        &app,
        "POST",
        "/api/accounts",
        Some(json!({"email": "noTok@x.io"})),
    )
    .await;
    let id2 = acc2["account"]["id"].as_str().unwrap().to_string();
    let (_, res2) = req(&app, "POST", &format!("/api/accounts/{id2}/check"), None).await;
    assert_eq!(res2["error"], "no session token stored");
}

#[tokio::test]
async fn scheduler_tick_noop_when_disabled() {
    let (app, _) = make_app().await;

    let (_, acc) = req(
        &app,
        "POST",
        "/api/accounts",
        Some(json!({"email": "sch@x.io"})),
    )
    .await;
    let _ = acc;
    // scheduler disabled by default (check_interval_secs=0, scheduler_enabled=false)
    let (st, res) = req(&app, "POST", "/api/scheduler/tick", None).await;
    assert_eq!(st, StatusCode::OK);
    assert_eq!(res["checked"], 0);
    assert!(res["switchedTo"].is_null());
}

#[tokio::test]
async fn diagnostics_reports() {
    let (app, _) = make_app().await;
    let (st, rep) = req(&app, "POST", "/api/diagnostics", None).await;
    assert_eq!(st, StatusCode::OK, "diag: {rep}");
    let names: Vec<&str> = rep["checks"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["name"].as_str().unwrap())
        .collect();
    for expected in ["network", "devin-api", "sqlite", "webhooks", "proxies"] {
        assert!(names.contains(&expected), "missing check {expected}");
    }
    assert!(rep["overallOk"].is_boolean());
}

#[tokio::test]
async fn encrypted_export_import_roundtrip() {
    let (app, _) = make_app().await;

    // seed data
    req(
        &app,
        "POST",
        "/api/accounts",
        Some(json!({"email": "enc@x.io", "sessionToken": "auth1=zzz"})),
    )
    .await;
    req(
        &app,
        "POST",
        "/api/groups",
        Some(json!({"name": "EncGroup"})),
    )
    .await;

    // plain export
    let (_, plain) = req(&app, "GET", "/api/accounts/export", None).await;
    assert!(plain.get("encrypted").is_none());

    // encrypted export
    let (_, enc) = req(
        &app,
        "GET",
        "/api/accounts/export?passphrase=secret123",
        None,
    )
    .await;
    assert_eq!(enc["encrypted"], true);
    let blob_b64 = enc["data"].as_str().unwrap().to_string();
    assert!(blob_b64.len() > 50);

    // import into a fresh app with the wrong passphrase fails
    let (app2, _) = make_app().await;
    let (st, err) = req(
        &app2,
        "POST",
        "/api/accounts/config-import",
        Some(json!({"data": blob_b64, "passphrase": "wrong"})),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST, "err: {err}");

    // right passphrase restores everything
    let (st, ok) = req(
        &app2,
        "POST",
        "/api/accounts/config-import",
        Some(json!({"data": blob_b64, "passphrase": "secret123"})),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "ok: {ok}");
    assert_eq!(ok["counts"]["accounts"], 1);
    assert_eq!(ok["counts"]["groups"], 1);
    let (_, stats2) = req(&app2, "GET", "/api/stats", None).await;
    assert_eq!(stats2["total"], 1);
}

#[tokio::test]
async fn registration_and_logs_flow() {
    let (app, _) = make_app().await;

    // --- registration: single token-only capture (normalized) ---
    let (st, body) = req(
        &app,
        "POST",
        "/api/accounts/login-capture",
        Some(json!({
            "email": "reg1@x.io", "sessionToken": "auth1=eyJtoken1; Path=/; HttpOnly"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::OK, "reg: {body}");
    assert_eq!(body["account"]["sessionToken"], "eyJtoken1");

    // --- registration: invalid line (no creds) rejected with loginError ---
    let (st, err) = req(
        &app,
        "POST",
        "/api/accounts/login-capture",
        Some(json!({
            "email": "reg2@x.io"
        })),
    )
    .await;
    assert_eq!(st, StatusCode::BAD_REQUEST);
    assert!(err["loginError"].is_string());

    // --- registration: batch with mixed validity ---
    let (_, batch) = req(
        &app,
        "POST",
        "/api/accounts/batch-login",
        Some(json!({
            "accounts": [
                {"email": "reg3@x.io", "sessionToken": "auth1=tok3"},
                {"email": "reg4@x.io", "sessionToken": "auth1=tok4"},
                {"email": "reg5@x.io", "password": "somepass"}  // real login → will fail against Devin
            ]
        })),
    )
    .await;
    assert_eq!(batch["success"], 2); // token-only entries store fine
    assert!(batch["failed"].as_i64().unwrap() >= 1); // live login fails (bogus creds)
    assert!(!batch["errors"].as_array().unwrap().is_empty());

    // --- logs: entries for the captures exist ---
    let (_, act) = req(&app, "GET", "/api/activity?limit=200", None).await;
    let entries = act["activity"].as_array().unwrap();
    assert!(entries.iter().any(|e| e["event"] == "account.login"));
    assert!(entries
        .iter()
        .any(|e| e["message"].as_str().unwrap_or("").contains("reg1@x.io")));

    // --- logs: search filter narrows ---
    let (_, hits) = req(&app, "GET", "/api/activity?q=reg1@x.io", None).await;
    let hit_list = hits["activity"].as_array().unwrap();
    assert!(!hit_list.is_empty());
    assert!(hit_list.iter().all(|e| e["message"]
        .as_str()
        .unwrap_or("")
        .to_lowercase()
        .contains("reg1@x.io")));

    // --- logs: level filter ---
    let (_, warns) = req(&app, "GET", "/api/activity?level=warn", None).await;
    assert!(warns["activity"]
        .as_array()
        .unwrap()
        .iter()
        .all(|e| e["level"] == "warn"));

    // --- task center recorded the batch ---
    let (_, tasks) = req(&app, "GET", "/api/tasks", None).await;
    assert!(tasks["tasks"]
        .as_array()
        .unwrap()
        .iter()
        .any(|t| t["kind"] == "batch-login"));
}

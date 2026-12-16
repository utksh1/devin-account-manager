use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    pub id: String,
    pub email: String,
    pub nickname: Option<String>,
    pub user_id: Option<String>,
    pub plan: String,
    pub plan_title: Option<String>,
    pub session_token: Option<String>,
    pub session_user_id: Option<String>,
    pub status: String,
    pub last_error: Option<String>,
    pub is_active: bool,
    pub group_id: Option<String>,
    pub proxy_id: Option<String>,
    pub machine_id: Option<String>,
    pub acu_used: f64,
    pub acu_limit: f64,
    pub plan_expires_at: Option<i64>,
    pub days_remaining: Option<i64>,
    pub last_checked_at: Option<i64>,
    pub last_used_at: Option<i64>,
    pub created_at: i64,
    pub updated_at: i64,
    pub tags: Vec<String>,
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct NewAccount {
    pub email: String,
    pub nickname: Option<String>,
    pub plan: Option<String>,
    pub plan_title: Option<String>,
    pub session_token: Option<String>,
    pub session_user_id: Option<String>,
    pub group_id: Option<String>,
    pub proxy_id: Option<String>,
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct UpdateAccount {
    pub email: Option<String>,
    pub nickname: Option<String>,
    pub plan: Option<String>,
    pub plan_title: Option<String>,
    pub session_token: Option<String>,
    pub session_user_id: Option<String>,
    pub group_id: Option<String>,
    pub proxy_id: Option<String>,
    pub tags: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Group {
    pub id: String,
    pub name: String,
    pub description: Option<String>,
    pub color: Option<String>,
    pub sort_order: i64,
    pub created_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewGroup {
    pub name: String,
    pub description: Option<String>,
    pub color: Option<String>,
    pub sort_order: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tag {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewTag {
    pub name: String,
    pub color: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ActivityEntry {
    pub id: i64,
    pub ts: i64,
    pub level: String,
    pub event: String,
    pub account_id: Option<String>,
    pub message: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AccountStats {
    pub total: i64,
    pub active: i64,
    pub error: i64,
    pub expiring_soon: i64,
    pub high_usage: i64,
}

// ---------- proxies ----------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Proxy {
    pub id: String,
    pub label: Option<String>,
    pub protocol: String,
    pub host: String,
    pub port: i64,
    pub username: Option<String>,
    pub password: Option<String>,
    pub status: String,
    pub latency_ms: Option<i64>,
    pub last_tested_at: Option<i64>,
    pub last_error: Option<String>,
    pub used_count: i64,
    pub fail_count: i64,
    pub last_used_at: Option<i64>,
    pub enabled: bool,
    #[serde(skip)]
    pub strategy: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewProxy {
    pub label: Option<String>,
    pub protocol: Option<String>,
    pub host: String,
    pub port: i64,
    pub username: Option<String>,
    pub password: Option<String>,
    pub enabled: Option<bool>,
}

// ---------- webhooks ----------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Webhook {
    pub id: String,
    pub kind: String,
    pub url: String,
    pub label: Option<String>,
    pub enabled: bool,
    pub telegram_chat_id: Option<String>,
    pub custom_template: Option<String>,
    pub events: Vec<String>,
    pub last_status: Option<String>,
    pub last_sent_at: Option<i64>,
    pub created_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewWebhook {
    pub kind: String,
    pub url: String,
    pub label: Option<String>,
    pub enabled: Option<bool>,
    pub telegram_chat_id: Option<String>,
    pub custom_template: Option<String>,
    pub events: Option<Vec<String>>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WebhookTest {
    pub message: String,
}

// ---------- tasks ----------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    pub kind: String,
    pub status: String,
    pub progress: f64,
    pub total: i64,
    pub done: i64,
    pub failed: i64,
    pub message: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

// ---------- machine ids ----------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MachineId {
    pub id: String,
    pub value: String,
    pub account_id: Option<String>,
    pub label: Option<String>,
    pub created_at: i64,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewMachineId {
    pub value: Option<String>,
    pub label: Option<String>,
    pub bind_account_id: Option<String>,
}

// ---------- diagnostics ----------

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagResult {
    pub name: String,
    pub ok: bool,
    pub latency_ms: Option<u64>,
    pub detail: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiagnosticsReport {
    pub overall_ok: bool,
    pub checks: Vec<DiagResult>,
}

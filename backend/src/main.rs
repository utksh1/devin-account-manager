pub mod api;
pub mod crypto;
pub mod db;
pub mod devin_api;
pub mod models;
pub mod proxy_pool;
pub mod webhooks;

use axum::Router;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tracing_subscriber::EnvFilter;

pub type AppState = Arc<Mutex<rusqlite::Connection>>;

/// Base64 helpers (std engine with padding) used for encrypted config blobs.
pub fn b64_encode(data: &[u8]) -> String {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD.encode(data)
}

pub fn b64_decode(s: &str) -> Result<Vec<u8>, String> {
    use base64::Engine;
    base64::engine::general_purpose::STANDARD
        .decode(s.as_bytes())
        .map_err(|e| e.to_string())
}

/// Default data dir: current working dir (portable), overridable with DAM_DATA_DIR.
/// Works identically on Linux, Windows, macOS.
pub fn db_path() -> PathBuf {
    let dir = std::env::var("DAM_DATA_DIR").unwrap_or_else(|_| ".".into());
    let p = PathBuf::from(dir);
    let _ = std::fs::create_dir_all(&p);
    p.join("devin_accounts.db")
}

pub fn embed_or_dist_dir() -> PathBuf {
    // Prefer dist/ next to the binary, then crate-relative candidates.
    if let Ok(exe) = std::env::current_exe() {
        if let Some(base) = exe.parent() {
            if base.join("dist").join("index.html").exists() {
                return base.join("dist");
            }
            if let Some(parent) = base.parent() {
                if parent.join("dist").join("index.html").exists() {
                    return parent.join("dist");
                }
            }
        }
    }
    for rel in ["backend/dist", "frontend/dist", "dist"] {
        let p = PathBuf::from(rel);
        if p.join("index.html").exists() {
            return p;
        }
    }
    PathBuf::from("backend/dist")
}

/// Background scheduler: periodic account checks + auto-switch.
async fn run_scheduler(state: AppState) {
    let mut tick: u64 = 0;
    loop {
        tokio::time::sleep(Duration::from_secs(30)).await;
        let interval: u64 = {
            let conn = state.lock().unwrap();
            conn.query_row(
                "SELECT value FROM settings WHERE key='check_interval_secs'",
                [],
                |r| r.get::<_, String>(0),
            )
            .ok()
            .and_then(|v| v.parse().ok())
            .filter(|secs: &u64| *secs >= 60)
            .unwrap_or(0)
        };
        if interval > 0 && tick.is_multiple_of(interval) {
            tracing::info!("scheduler tick: checking accounts");
            let _ = api::run_scheduler_cycle(&state).await;
        }
        tick += 1;
    }
}

/// Build the application router with the given state (used by main and tests).
pub fn build_app(state: AppState) -> Router {
    let static_dir = embed_or_dist_dir();
    Router::new()
        .merge(api::routes())
        .fallback_service(
            tower_http::services::ServeDir::new(&static_dir).append_index_html_on_directories(true),
        )
        .layer(tower_http::cors::CorsLayer::permissive())
        .with_state(state)
}

#[tokio::main]
async fn main() {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let conn = db::init_db(&db_path()).expect("failed to open sqlite db");
    let state: AppState = Arc::new(Mutex::new(conn));

    // spawn background scheduler
    tokio::spawn(run_scheduler(state.clone()));

    let app = build_app(state);

    let port: u16 = std::env::var("DAM_PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(8787);
    let addr = format!("0.0.0.0:{port}");
    let listener = tokio::net::TcpListener::bind(&addr).await.expect("bind");
    tracing::info!("Devin Account Manager listening on http://{addr}");
    axum::serve(listener, app).await.expect("server error");
}

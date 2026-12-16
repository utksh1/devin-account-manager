//! Devin Account Manager — binary entrypoint.
//! Serves the REST API + embedded SPA and runs the background scheduler.

use devin_account_manager::{build_app, db, db_path, run_scheduler, AppState};
use std::sync::{Arc, Mutex};
use tracing_subscriber::EnvFilter;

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

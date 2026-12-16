use rusqlite::Connection;
use std::path::Path;

/// Database bootstrap: create tables and seed defaults.
/// Schema v2 — adds proxies, webhooks, tasks, machine_ids, registration_queue.
pub fn init_db(path: &Path) -> Result<Connection, rusqlite::Error> {
    let conn = Connection::open(path)?;
    conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")?;
    conn.execute_batch(
        r#"
        CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS groups (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            description TEXT,
            color TEXT,
            sort_order INTEGER NOT NULL DEFAULT 0,
            created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tags (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL UNIQUE,
            color TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS proxies (
            id TEXT PRIMARY KEY,
            label TEXT,
            protocol TEXT NOT NULL DEFAULT 'http',
            host TEXT NOT NULL,
            port INTEGER NOT NULL,
            username TEXT,
            password TEXT,
            status TEXT NOT NULL DEFAULT 'untested',
            latency_ms INTEGER,
            last_tested_at INTEGER,
            last_error TEXT,
            used_count INTEGER NOT NULL DEFAULT 0,
            fail_count INTEGER NOT NULL DEFAULT 0,
            last_used_at INTEGER,
            enabled INTEGER NOT NULL DEFAULT 1,
            strategy TEXT NOT NULL DEFAULT 'round_robin',
            created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS webhooks (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            url TEXT NOT NULL,
            label TEXT,
            enabled INTEGER NOT NULL DEFAULT 1,
            telegram_chat_id TEXT,
            custom_template TEXT,
            events TEXT NOT NULL DEFAULT '[]',
            last_status TEXT,
            last_sent_at INTEGER,
            created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS machine_ids (
            id TEXT PRIMARY KEY,
            value TEXT NOT NULL UNIQUE,
            account_id TEXT UNIQUE REFERENCES accounts(id) ON DELETE SET NULL,
            label TEXT,
            created_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            kind TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'queued',
            progress REAL NOT NULL DEFAULT 0,
            total INTEGER NOT NULL DEFAULT 0,
            done INTEGER NOT NULL DEFAULT 0,
            failed INTEGER NOT NULL DEFAULT 0,
            message TEXT,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS accounts (
            id TEXT PRIMARY KEY,
            email TEXT NOT NULL,
            nickname TEXT,
            user_id TEXT,
            plan TEXT NOT NULL DEFAULT 'Free',
            plan_title TEXT,
            session_token TEXT,
            session_user_id TEXT,
            status TEXT NOT NULL DEFAULT 'unknown',
            last_error TEXT,
            is_active INTEGER NOT NULL DEFAULT 0,
            group_id TEXT REFERENCES groups(id) ON DELETE SET NULL,
            proxy_id TEXT REFERENCES proxies(id) ON DELETE SET NULL,
            machine_id TEXT,
            acu_used REAL NOT NULL DEFAULT 0,
            acu_limit REAL NOT NULL DEFAULT 0,
            plan_expires_at INTEGER,
            days_remaining INTEGER,
            last_checked_at INTEGER,
            last_used_at INTEGER,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );

        CREATE TABLE IF NOT EXISTS account_tags (
            account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
            tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
            PRIMARY KEY (account_id, tag_id)
        );

        CREATE TABLE IF NOT EXISTS activity_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ts INTEGER NOT NULL,
            level TEXT NOT NULL DEFAULT 'info',
            event TEXT NOT NULL,
            account_id TEXT,
            message TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_accounts_group ON accounts(group_id);
        CREATE INDEX IF NOT EXISTS idx_accounts_proxy ON accounts(proxy_id);
        CREATE INDEX IF NOT EXISTS idx_activity_ts ON activity_log(ts);
        CREATE INDEX IF NOT EXISTS idx_account_tags_tag ON account_tags(tag_id);
        CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
        "#,
    )?;

    // v1 → v2 migration for existing installs: add missing columns
    let has_proxy_col: bool = conn
        .query_row(
            "SELECT COUNT(1) FROM pragma_table_info('accounts') WHERE name='proxy_id'",
            [],
            |r| r.get::<_, i64>(0),
        )
        .map(|c| c > 0)
        .unwrap_or(false);
    if !has_proxy_col {
        conn.execute_batch(
            "ALTER TABLE accounts ADD COLUMN proxy_id TEXT REFERENCES proxies(id) ON DELETE SET NULL;
             ALTER TABLE accounts ADD COLUMN machine_id TEXT;",
        )?;
    }
    let has_proxies: bool = conn
        .query_row(
            "SELECT COUNT(1) FROM sqlite_master WHERE type='table' AND name='proxies'",
            [],
            |r| r.get::<_, i64>(0),
        )
        .map(|c| c > 0)
        .unwrap_or(false);
    if !has_proxies {
        // Fresh tables for upgraded-from-v1 DBs (CREATE IF NOT EXISTS above already covers new DBs)
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS proxies (
                id TEXT PRIMARY KEY, label TEXT, protocol TEXT NOT NULL DEFAULT 'http',
                host TEXT NOT NULL, port INTEGER NOT NULL, username TEXT, password TEXT,
                status TEXT NOT NULL DEFAULT 'untested', latency_ms INTEGER, last_tested_at INTEGER,
                last_error TEXT, used_count INTEGER NOT NULL DEFAULT 0, fail_count INTEGER NOT NULL DEFAULT 0,
                last_used_at INTEGER, enabled INTEGER NOT NULL DEFAULT 1,
                strategy TEXT NOT NULL DEFAULT 'round_robin', created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS webhooks (
                id TEXT PRIMARY KEY, kind TEXT NOT NULL, url TEXT NOT NULL, label TEXT,
                enabled INTEGER NOT NULL DEFAULT 1, telegram_chat_id TEXT, custom_template TEXT,
                events TEXT NOT NULL DEFAULT '[]', last_status TEXT, last_sent_at INTEGER,
                created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS machine_ids (
                id TEXT PRIMARY KEY, value TEXT NOT NULL UNIQUE,
                account_id TEXT UNIQUE REFERENCES accounts(id) ON DELETE SET NULL,
                label TEXT, created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY, kind TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
                progress REAL NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
                done INTEGER NOT NULL DEFAULT 0, failed INTEGER NOT NULL DEFAULT 0,
                message TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
            );
            "#,
        )?;
    }

    // Seed default settings (only if missing)
    let defaults: &[(&str, &str)] = &[
        ("theme", "blue"),
        ("dark_mode", "false"),
        ("privacy_mode", "false"),
        ("language", "en"),
        ("check_interval_secs", "0"),
        ("auto_switch", "false"),
        ("acu_warn_threshold", "80"),
        ("webhook_on_check", "true"),
        ("scheduler_enabled", "false"),
    ];
    for (k, v) in defaults {
        conn.execute(
            "INSERT OR IGNORE INTO settings(key, value) VALUES(?1, ?2)",
            [*k, *v],
        )?;
    }
    conn.execute(
        "INSERT OR IGNORE INTO meta(key, value) VALUES('schema_version', '2')",
        [],
    )?;
    Ok(conn)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn init_creates_all_tables() {
        let dir = std::env::temp_dir().join(format!("dam-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let conn = init_db(&dir.join("t.db")).unwrap();
        for table in [
            "accounts",
            "groups",
            "tags",
            "account_tags",
            "activity_log",
            "settings",
            "proxies",
            "webhooks",
            "machine_ids",
            "tasks",
            "meta",
        ] {
            let n: i64 = conn
                .query_row(
                    &format!(
                        "SELECT COUNT(1) FROM sqlite_master WHERE type='table' AND name='{}'",
                        table
                    ),
                    [],
                    |r| r.get(0),
                )
                .unwrap();
            assert_eq!(n, 1, "table {table} missing");
        }
        // idempotent
        drop(conn);
        let conn = init_db(&dir.join("t.db")).unwrap();
        drop(conn);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn seeds_default_settings() {
        let dir = std::env::temp_dir().join(format!("dam-test-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let conn = init_db(&dir.join("t.db")).unwrap();
        let theme: String = conn
            .query_row("SELECT value FROM settings WHERE key='theme'", [], |r| {
                r.get(0)
            })
            .unwrap();
        assert_eq!(theme, "blue");
        let _ = std::fs::remove_dir_all(&dir);
    }
}

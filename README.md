# Devin Account Manager

A web-based multi-account manager for [Devin](https://app.devin.ai) — inspired by the Kiro Account Manager's UX, rebuilt as a **Rust (Axum) + SQLite** backend with a **React + Vite + Tailwind + Zustand** frontend. One binary serves both the API and the UI. **Cross-platform: Linux, Windows, macOS.**

## Quick start (any OS)

```bash
# 1. Build the frontend
cd frontend && npm install && npm run build

# 2. Build & run the Rust server (serves UI + API on one port)
cd ../backend && cargo run --release
# → http://localhost:8787
```

| OS | Prerequisites |
| --- | --- |
| Linux | `cargo` (rustup), Node 18+; binary runs anywhere |
| Windows | Rustup (MSVC toolchain), Node 18+; `cargo run --release` → `devin-account-manager.exe` |
| macOS | Rustup + Node 18+; universal build |

Environment variables: `DAM_PORT` (default 8787), `DAM_DATA_DIR` (default: current dir, holds `devin_accounts.db`). Prebuilt binaries for all three OSes come from CI artifacts (`.github/workflows/ci.yml`).

## Features

### Registration (login-capture)
- Dedicated **Registration** page with single-account and batch-queue modes
- Single: email + password → authenticates via Devin's `auth1` endpoint and stores the resulting session automatically; `auth1` token fallback for cookie-paste workflows
- Batch queue: paste lines of `email,password` · `email,auth1=…` · `email,password,auth1=…` (`#` comments skipped); invalid lines are flagged with line numbers before you run anything
- Retry-failed reloads just the failed lines; per-account egress-proxy assignment; run history with progress in the Task Center
- Batch results distinguish captured vs failed, with per-line error details

### Multi-account management
- Add, edit, delete accounts; one-click switch of the active account (animated glow border)
- Token-only import: paste the `auth1` cookie (raw, `auth1=…`, or full Cookie header — normalized automatically)
- Plan + ACU usage check against `GET /api/personal-analytics/usage-limit` and `GET /api/billing/subscription`
- Groups (colored) and tags (colored pills, card ring effects), batch tagging, filters (search/status/group/tag)

### Proxy pool
- http / https / socks5 egress proxies with per-account binding — bound accounts route all API traffic through their proxy
- 4 dispatch strategies: round-robin, random, least-used, first-alive (incl. a `/api/proxies/pick` endpoint)
- Health validation (single + batch, task-tracked), latency + alive/dead status, usage counters

### Notifications
- Webhooks for DingTalk / WeCom / Feishu / Telegram / Discord / Slack / custom JSON template
- 7 event types (batch completed/error, account switched/expired, check failed, login success/failed), test-send button

### Ops
- Background scheduler: periodic session checks (configurable interval ≥ 60s) + auto-switch when the active account is exhausted or expired
- Task center with live progress for batch operations
- Diagnostics panel: network → app.devin.ai, API reachability, SQLite health, active session spot-check, webhook/proxy summary
- Config export/import with **AES-256-GCM encryption** (PBKDF2-derived key, `DAMENC1` format) or plain JSON
- Machine-ID manager: generate 64-hex device identifiers, bind per account
- 15 theme colors, dark mode, privacy mode (masked emails/tokens), fully responsive UI

### Logs
- Dedicated **Logs** page over the activity log: free-text search across message and event (case-insensitive), level chips (info/warn/error), event dropdown built from the events actually present, row-limit control (200/500/1000)
- Live mode: auto-refresh every 5s with a Live/Paused toggle; manual reload any time
- CSV export of exactly the filtered view (proper quoting, ISO timestamps); clear-all with confirmation
- Backend supports the same filters (`/api/activity?q=…&level=…&event=…`), so filtering can be server-side for big logs

## API (same-origin `/api`)

| Area | Endpoints |
| --- | --- |
| Accounts | `GET/POST /accounts`, `GET/PUT/DELETE /accounts/{id}`, `POST /accounts/{id}/switch`, `POST /accounts/{id}/check`, `POST /accounts/check-all` |
| Login capture | `POST /accounts/login-capture`, `POST /accounts/batch-login` |
| Import/export | `POST /accounts/import`, `GET /accounts/export[?passphrase=…]`, `POST /accounts/config-import` |
| Groups / tags | `GET/POST /groups`, `PUT/DELETE /groups/{id}`, `GET/POST /tags`, `DELETE /tags/{id}` |
| Proxies | `GET/POST /proxies`, `DELETE /proxies/{id}`, `POST /proxies/{id}/check`, `POST /proxies/check-all`, `GET /proxies/pick?strategy=…` |
| Webhooks | `GET/POST /webhooks`, `DELETE /webhooks/{id}`, `POST /webhooks/{id}/test` |
| Machine IDs | `GET/POST /machine-ids`, `DELETE /machine-ids/{id}` |
| Ops | `GET /stats`, `GET/DELETE /activity`, `GET/PUT /settings`, `GET /tasks`, `POST /diagnostics`, `POST /scheduler/tick` |

## Development & tests

```bash
# backend: 38 tests (25 unit + 13 integration, in-process router + temp SQLite)
cd backend && cargo test

# frontend: type-check, unit tests (vitest + RTL, 60 tests incl. registration parser + log helpers), production build
cd frontend && npx tsc -b && npm test && npm run build

# end-to-end: boots the release server + headless Chromium, 30 UI checks
cd backend && cargo build --release
cd ../frontend && node e2e/run-e2e.mjs
```

CI (`.github/workflows/ci.yml`) runs on every push/PR across **ubuntu / windows / macos**:
`cargo fmt` → `cargo clippy` → `cargo test` → frontend `tsc + vitest + build` → release build artifact per OS.

## Adding an account

1. Log in at app.devin.ai, open DevTools → Application → Cookies, copy the `auth1` cookie value.
2. Accounts → **Capture** (email + cookie) or **Add** (token-only).
3. Click **Check** on the card to verify the session and pull plan + ACU usage.

## Layout

```
backend/
  src/main.rs        lib+bin: server, static serving, scheduler, b64 helpers
  src/api.rs         all REST handlers
  src/db.rs          schema v2 + migrations
  src/devin_api.rs   Devin client (auth1 login, usage, subscription, proxy-aware)
  src/proxy_pool.rs  strategies + validation
  src/webhooks.rs    provider templates + delivery
  src/crypto.rs      AES-256-GCM config encryption
  tests/api_integration.rs   integration tests
frontend/
  src/pages/         Home, Accounts, FeaturesPages (Proxies/Webhooks/MachineIDs/Tasks/Diagnostics)
  src/components/    layout (Sidebar, TitleBar), accounts (cards, dialogs), ui primitives
  src/store/useStore.ts        Zustand store
  e2e/run-e2e.mjs    Playwright E2E
```

Note: bulk *sign-up* of brand-new Devin accounts (like the Kiro project's disposable-email registrar) is intentionally not included — the Registration page captures sessions for accounts you already control (email+password login or your own pasted token). Machine IDs here are a manager for your own tooling, not a ban-evasion device.

License: AGPL-3.0

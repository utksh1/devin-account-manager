//! Minimal client for Devin's internal web API (same endpoints the webapp uses).
//!
//! Research findings (from app.devin.ai bundle analysis):
//! - API base path: `/api` (same-origin, session cookie auth via `credentials: include`)
//! - Auth: POST /api/auth1/password/login {email,password} → sets session cookie
//! - Usage: GET /api/personal-analytics/usage-limit
//! - Subscription: GET /api/billing/subscription
//! - Logout: POST /api/auth1/logout
//! - Optional per-account egress proxy (http/socks5) for all requests.

use reqwest::blocking::Client;
use serde_json::Value;

pub const DEVIN_APP_BASE: &str = "https://app.devin.ai";

#[derive(Debug)]
pub enum DevinError {
    Network(String),
    Unauthorized(String),
    Parse(String),
}

impl std::fmt::Display for DevinError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            DevinError::Network(e) => write!(f, "network error: {e}"),
            DevinError::Unauthorized(e) => write!(f, "unauthorized: {e}"),
            DevinError::Parse(e) => write!(f, "unexpected response: {e}"),
        }
    }
}

/// Build a blocking client, optionally with a cookie and an egress proxy URL.
pub fn http_client(cookie: Option<&str>, proxy_url: Option<&str>) -> Client {
    let mut headers = reqwest::header::HeaderMap::new();
    headers.insert("accept", "application/json".parse().unwrap());
    headers.insert("x-cog-client", "web".parse().unwrap());
    if let Some(c) = cookie {
        if let Ok(v) = c.parse() {
            headers.insert(reqwest::header::COOKIE, v);
        }
    }
    let mut b = Client::builder()
        .default_headers(headers)
        .timeout(std::time::Duration::from_secs(20));
    if let Some(pu) = proxy_url {
        if let Ok(p) = reqwest::Proxy::all(pu) {
            b = b.proxy(p);
        }
    }
    b.build().expect("reqwest client")
}

fn check_auth(resp: &reqwest::blocking::Response, body: &Value) -> Result<(), DevinError> {
    let status = resp.status().as_u16();
    if status == 401 || status == 403 {
        return Err(DevinError::Unauthorized(
            body.pointer("/detail")
                .and_then(|v| v.as_str())
                .unwrap_or("session expired")
                .to_string(),
        ));
    }
    if !resp.status().is_success() {
        return Err(DevinError::Network(format!("HTTP {}", resp.status())));
    }
    Ok(())
}

/// GET /api/personal-analytics/usage-limit with the account's cookie.
pub fn fetch_usage(cookie: &str, proxy_url: Option<&str>) -> Result<Value, DevinError> {
    let url = format!("{DEVIN_APP_BASE}/api/personal-analytics/usage-limit?include_unlimited_usage=true");
    let resp = http_client(Some(cookie), proxy_url)
        .get(&url)
        .send()
        .map_err(|e| DevinError::Network(e.to_string()))?;
    let status = resp.status();
    let body: Value = resp
        .json()
        .map_err(|e| DevinError::Parse(e.to_string()))?;
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return Err(DevinError::Unauthorized(
            body.pointer("/detail")
                .and_then(|v| v.as_str())
                .unwrap_or("session expired")
                .to_string(),
        ));
    }
    if !status.is_success() {
        return Err(DevinError::Network(format!("HTTP {status}")));
    }
    Ok(body)
}

/// GET /api/billing/subscription — plan title etc.
pub fn fetch_subscription(cookie: &str, proxy_url: Option<&str>) -> Result<Value, DevinError> {
    let url = format!("{DEVIN_APP_BASE}/api/billing/subscription");
    let resp = http_client(Some(cookie), proxy_url)
        .get(&url)
        .send()
        .map_err(|e| DevinError::Network(e.to_string()))?;
    let status = resp.status();
    let body: Value = resp
        .json()
        .map_err(|e| DevinError::Parse(e.to_string()))?;
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return Err(DevinError::Unauthorized(
            body.pointer("/detail")
                .and_then(|v| v.as_str())
                .unwrap_or("session expired")
                .to_string(),
        ));
    }
    if !status.is_success() {
        return Err(DevinError::Network(format!("HTTP {status}")));
    }
    Ok(body)
}

/// POST /api/auth1/password/login — returns set-cookie headers (all cookies).
/// Used by the login-capture "registration" flow.
pub fn password_login(
    email: &str,
    password: &str,
    proxy_url: Option<&str>,
) -> Result<(Option<String>, Value), DevinError> {
    let url = format!("{DEVIN_APP_BASE}/api/auth1/password/login");
    let resp = http_client(None, proxy_url)
        .post(&url)
        .json(&serde_json::json!({ "email": email, "password": password }))
        .send()
        .map_err(|e| DevinError::Network(e.to_string()))?;
    let status = resp.status();
    let cookies: Vec<String> = resp
        .headers()
        .get_all(reqwest::header::SET_COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok().map(|s| s.to_string()))
        .collect();
    // combine all set-cookie values into a request "Cookie:" header form
    let cookie_pair = if cookies.is_empty() {
        None
    } else {
        Some(
            cookies
                .iter()
                .filter_map(|c| c.split(';').next().map(|s| s.to_string()))
                .collect::<Vec<_>>()
                .join("; "),
        )
    };
    let body: Value = resp
        .json()
        .map_err(|e| DevinError::Parse(e.to_string()))?;
    if status.as_u16() == 401 {
        let msg = body
            .pointer("/detail")
            .and_then(|v| v.as_str())
            .unwrap_or("invalid email or password");
        return Err(DevinError::Unauthorized(msg.to_string()));
    }
    if !status.is_success() {
        return Err(DevinError::Network(format!("HTTP {status}")));
    }
    Ok((cookie_pair, body))
}

/// POST /api/auth1/logout — invalidate the session server-side.
pub fn logout(cookie: &str, proxy_url: Option<&str>) -> Result<(), DevinError> {
    let url = format!("{DEVIN_APP_BASE}/api/auth1/logout");
    let resp = http_client(Some(cookie), proxy_url)
        .post(&url)
        .json(&serde_json::json!({ "all_sessions": false }))
        .send()
        .map_err(|e| DevinError::Network(e.to_string()))?;
    if !resp.status().is_success() {
        return Err(DevinError::Network(format!("HTTP {}", resp.status())));
    }
    Ok(())
}

/// Extract the auth1 cookie from a pasted value. Accepts:
/// - raw cookie value `eyJ...`
/// - `auth1=eyJ...`
/// - full header `auth1=eyJ...; other=x`
pub fn normalize_session_token(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    if let Some(rest) = trimmed.strip_prefix("Cookie:") {
        return normalize_session_token(rest.trim());
    }
    // find auth1=... within a list
    for part in trimmed.split(';') {
        let p = part.trim();
        if let Some(v) = p.strip_prefix("auth1=") {
            return v.trim().to_string();
        }
    }
    // bare value (no auth1= prefix): keep as-is
    trimmed.to_string()
}

/// Classify a plan title into a tier for badge colors.
pub fn classify_plan(title: &str) -> String {
    let t = title.to_uppercase();
    if t.contains("TEAM") {
        "Team".into()
    } else if t.contains("ENTERPRISE") {
        "Enterprise".into()
    } else if t.contains("PRO") {
        "Pro".into()
    } else if t.contains("CORE") {
        "Core".into()
    } else {
        "Free".into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalize_bare_value() {
        assert_eq!(normalize_session_token("eyJabc.123"), "eyJabc.123");
    }

    #[test]
    fn normalize_auth1_pair() {
        assert_eq!(normalize_session_token("auth1=eyJxyz"), "eyJxyz");
    }

    #[test]
    fn normalize_full_header() {
        assert_eq!(
            normalize_session_token("auth1=eyJfirst; other=zz; path=/"),
            "eyJfirst"
        );
    }

    #[test]
    fn normalize_cookie_prefix() {
        assert_eq!(normalize_session_token("Cookie: auth1=abc"), "abc");
    }

    #[test]
    fn normalize_empty() {
        assert_eq!(normalize_session_token("   "), "");
    }

    #[test]
    fn plan_classification() {
        assert_eq!(classify_plan("Devin Team"), "Team");
        assert_eq!(classify_plan("DEVIN ENTERPRISE"), "Enterprise");
        assert_eq!(classify_plan("Devin Pro"), "Pro");
        assert_eq!(classify_plan("Devin Core"), "Core");
        assert_eq!(classify_plan("Free"), "Free");
        assert_eq!(classify_plan(""), "Free");
    }
}

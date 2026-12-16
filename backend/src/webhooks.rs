//! Webhook notifications for key events (DingTalk/WeCom/Feishu/Telegram/Discord/Slack/custom).
//! Mirrors Kiro's webhook center, adapted for Devin events.

use crate::models::Webhook;
use serde_json::{json, Value};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Event {
    BatchCompleted,
    BatchError,
    AccountSwitched,
    AccountExpired,
    CheckFailed,
    LoginSuccess,
    LoginFailed,
}

impl Event {
    pub fn as_str(&self) -> &'static str {
        match self {
            Event::BatchCompleted => "batch-completed",
            Event::BatchError => "batch-error",
            Event::AccountSwitched => "account-switched",
            Event::AccountExpired => "account-expired",
            Event::CheckFailed => "check-failed",
            Event::LoginSuccess => "login-success",
            Event::LoginFailed => "login-failed",
        }
    }
    pub fn label(&self) -> &'static str {
        match self {
            Event::BatchCompleted => "Batch completed",
            Event::BatchError => "Batch error",
            Event::AccountSwitched => "Account switched",
            Event::AccountExpired => "Account expired",
            Event::CheckFailed => "Check failed",
            Event::LoginSuccess => "Login success",
            Event::LoginFailed => "Login failed",
        }
    }
}

pub const ALL_EVENTS: &[Event] = &[
    Event::BatchCompleted,
    Event::BatchError,
    Event::AccountSwitched,
    Event::AccountExpired,
    Event::CheckFailed,
    Event::LoginSuccess,
    Event::LoginFailed,
];

/// Build the provider-specific JSON payload.
pub fn build_payload(hook: &Webhook, event: Event, title: &str, message: &str) -> Value {
    match hook.kind.as_str() {
        "dingtalk" => json!({
            "msgtype": "markdown",
            "markdown": { "title": title, "text": format!("### {}\n{}", title, message) }
        }),
        "wechat-work" => json!({
            "msgtype": "markdown",
            "markdown": { "content": format!("**{}**\n{}", title, message) }
        }),
        "feishu" => json!({
            "msg_type": "text",
            "content": { "text": format!("[{}] {}", title, message) }
        }),
        "telegram" => json!({
            "chat_id": hook.telegram_chat_id.clone().unwrap_or_default(),
            "text": format!("*{}* — {}", title.replace('*', "\\*"), message),
            "parse_mode": "Markdown"
        }),
        "discord" => json!({
            "username": "Devin Account Manager",
            "embeds": [{
                "title": title,
                "description": message,
                "color": if event == Event::BatchError || event == Event::LoginFailed || event == Event::CheckFailed { 0xef4444 } else { 0x5b8cff }
            }]
        }),
        "slack" => json!({
            "text": format!("*{}*\n{}", title, message)
        }),
        _ => {
            // custom: replace {{title}} {{message}} placeholders in the template
            if let Some(tpl) = &hook.custom_template {
                let body = tpl
                    .replace("{{title}}", title)
                    .replace("{{message}}", message);
                serde_json::from_str(&body)
                    .unwrap_or(json!({ "text": format!("{} — {}", title, message) }))
            } else {
                json!({ "title": title, "message": message, "level": event.as_str() })
            }
        }
    }
}

/// Send a notification for an event to all enabled webhooks subscribed to it.
/// Best-effort: failures are reported per-webhook, never fatal.
pub fn notify(
    hooks: &[Webhook],
    event: Event,
    title: &str,
    message: &str,
) -> Vec<(String, Result<(), String>)> {
    let mut results = Vec::new();
    for hook in hooks {
        if !hook.enabled || !hook.events.iter().any(|e| e == event.as_str()) {
            continue;
        }
        let payload = build_payload(hook, event, title, message);
        let url = if hook.kind == "telegram" {
            let _chat = hook.telegram_chat_id.clone().unwrap_or_default();
            format!("{}/sendMessage", hook.url)
        } else {
            hook.url.clone()
        };
        let res = send(&url, &payload);
        results.push((hook.id.clone(), res));
    }
    results
}

fn send(url: &str, payload: &Value) -> Result<(), String> {
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;
    let resp = client
        .post(url)
        .json(payload)
        .send()
        .map_err(|e| e.to_string())?;
    if resp.status().is_success() {
        Ok(())
    } else {
        Err(format!("HTTP {}", resp.status()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_hook(kind: &str, events: &[&str]) -> Webhook {
        Webhook {
            id: "wh1".into(),
            kind: kind.into(),
            url: "https://example.com/hook".into(),
            label: None,
            enabled: true,
            telegram_chat_id: Some("12345".into()),
            custom_template: Some(r#"{"text":"{{title}}: {{message}}"}"#.into()),
            events: events.iter().map(|s| s.to_string()).collect(),
            last_status: None,
            last_sent_at: None,
            created_at: 0,
        }
    }

    #[test]
    fn event_names_stable() {
        assert_eq!(Event::BatchCompleted.as_str(), "batch-completed");
        assert_eq!(ALL_EVENTS.len(), 7);
    }

    #[test]
    fn dingtalk_payload_is_markdown() {
        let h = test_hook("dingtalk", &["batch-completed"]);
        let p = build_payload(&h, Event::BatchCompleted, "T", "M");
        assert_eq!(p["msgtype"], "markdown");
        assert!(p["markdown"]["text"].as_str().unwrap().contains("T"));
    }

    #[test]
    fn telegram_payload_has_chat_id() {
        let h = test_hook("telegram", &["login-success"]);
        let p = build_payload(&h, Event::LoginSuccess, "T", "M");
        assert_eq!(p["chat_id"], "12345");
    }

    #[test]
    fn discord_payload_is_embed() {
        let h = test_hook("discord", &["check-failed"]);
        let p = build_payload(&h, Event::CheckFailed, "T", "M");
        assert!(p["embeds"].is_array());
        assert_eq!(p["embeds"][0]["color"], 0xef4444);
    }

    #[test]
    fn custom_template_placeholders_replaced() {
        let h = test_hook("custom", &["account-expired"]);
        let p = build_payload(&h, Event::AccountExpired, "Alert", "expired!");
        assert_eq!(p["text"], "Alert: expired!");
    }

    #[test]
    fn notify_skips_unsubscribed_and_disabled() {
        let mut h = test_hook("custom", &["login-success"]);
        h.enabled = false;
        let out = notify(&[h], Event::LoginSuccess, "t", "m");
        assert!(out.is_empty());
        let h2 = test_hook("custom", &["login-failed"]);
        let out2 = notify(&[h2], Event::LoginSuccess, "t", "m");
        assert!(out2.is_empty());
    }
}

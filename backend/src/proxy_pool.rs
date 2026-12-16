//! Proxy pool: http/https/socks5 egress proxies with health checks and
//! round-robin / random / least-used / first-alive scheduling.
//! Bound accounts route their Devin API traffic through their assigned proxy.

use crate::models::Proxy;
use rand::seq::SliceRandom;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Strategy {
    RoundRobin,
    Random,
    LeastUsed,
    FirstAlive,
}

impl Strategy {
    pub fn parse(s: &str) -> Strategy {
        match s {
            "random" => Strategy::Random,
            "least_used" => Strategy::LeastUsed,
            "first_alive" => Strategy::FirstAlive,
            _ => Strategy::RoundRobin,
        }
    }
    pub fn as_str(&self) -> &'static str {
        match self {
            Strategy::RoundRobin => "round_robin",
            Strategy::Random => "random",
            Strategy::LeastUsed => "least_used",
            Strategy::FirstAlive => "first_alive",
        }
    }
}

/// URL form: protocol://user:pass@host:port
pub fn proxy_url(p: &Proxy) -> String {
    let auth = match (&p.username, &p.password) {
        (Some(u), Some(pw)) => format!("{u}:{pw}@"),
        (Some(u), None) => format!("{u}@"),
        _ => String::new(),
    };
    format!("{}://{}{}:{}", p.protocol, auth, p.host, p.port)
}

/// Pick the next proxy by strategy from the enabled+alive list.
pub fn pick<'a>(
    proxies: &'a [Proxy],
    strategy: Strategy,
    counter: &mut usize,
) -> Option<&'a Proxy> {
    let pool: Vec<&Proxy> = proxies
        .iter()
        .filter(|p| p.enabled && (p.status == "alive" || p.status == "untested"))
        .collect();
    if pool.is_empty() {
        return None;
    }
    let pick_idx = match strategy {
        Strategy::RoundRobin => {
            let i = *counter % pool.len();
            *counter += 1;
            i
        }
        Strategy::Random => {
            let mut rng = rand::thread_rng();
            pool.choose(&mut rng)
                .map(|p| p.id.clone())
                .and(Some(usize::MAX))
                .map(|_| usize::MAX)
                .unwrap_or(0)
        }
        Strategy::LeastUsed => pool
            .iter()
            .enumerate()
            .min_by_key(|(_, p)| p.used_count + p.fail_count)
            .map(|(i, _)| i)
            .unwrap_or(0),
        Strategy::FirstAlive => pool.iter().position(|p| p.status == "alive").unwrap_or(0),
    };
    if pick_idx == usize::MAX {
        // random pick: choose returns a random &Proxy; find its index
        let mut rng = rand::thread_rng();
        if let Some(chosen) = pool.choose(&mut rng) {
            let id = chosen.id.clone();
            return pool.into_iter().find(|p| p.id == id);
        }
        return None;
    }
    pool.into_iter().nth(pick_idx)
}

/// Validate a proxy by issuing a small GET through it.
pub fn validate(p: &Proxy) -> (bool, Option<u64>, Option<String>) {
    let url = proxy_url(p);
    let proxy = match reqwest::Proxy::all(&url).or_else(|_| reqwest::Proxy::http(&url)) {
        Ok(p) => p,
        Err(e) => return (false, None, Some(e.to_string())),
    };
    let client = match reqwest::blocking::Client::builder()
        .proxy(proxy)
        .timeout(std::time::Duration::from_secs(12))
        .build()
    {
        Ok(c) => c,
        Err(e) => return (false, None, Some(e.to_string())),
    };
    let t0 = std::time::Instant::now();
    match client.get("https://app.devin.ai/").send() {
        Ok(resp) => {
            let ms = t0.elapsed().as_millis() as u64;
            (resp.status().is_success(), Some(ms), None)
        }
        Err(e) => (false, None, Some(e.to_string())),
    }
}

/// Generate a random machine-id style value (64 hex chars) for new bindings.
pub fn generate_machine_id() -> String {
    use rand::Rng;
    let mut rng = rand::thread_rng();
    (0..64)
        .map(|_| format!("{:x}", rng.gen_range(0..16)))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_proxy(id: &str, status: &str, used: i64, enabled: bool) -> Proxy {
        Proxy {
            id: id.into(),
            label: None,
            protocol: "http".into(),
            host: "127.0.0.1".into(),
            port: 8080,
            username: None,
            password: None,
            status: status.into(),
            latency_ms: None,
            last_tested_at: None,
            last_error: None,
            used_count: used,
            fail_count: 0,
            last_used_at: None,
            enabled,
            strategy: None,
            created_at: 0,
        }
    }

    #[test]
    fn proxy_url_forms() {
        let mut p = mk_proxy("1", "alive", 0, true);
        assert_eq!(proxy_url(&p), "http://127.0.0.1:8080");
        p.username = Some("u".into());
        p.password = Some("p".into());
        assert_eq!(proxy_url(&p), "http://u:p@127.0.0.1:8080");
    }

    #[test]
    fn pick_respects_enabled_and_status() {
        let proxies = vec![
            mk_proxy("a", "alive", 0, true),
            mk_proxy("b", "dead", 0, true),
            mk_proxy("c", "alive", 0, false),
        ];
        let mut counter = 0;
        let picked = pick(&proxies, Strategy::RoundRobin, &mut counter).unwrap();
        assert_eq!(picked.id, "a"); // only 'a' qualifies
                                    // repeated picks stay on 'a' (single-element pool)
        assert_eq!(
            pick(&proxies, Strategy::RoundRobin, &mut counter)
                .unwrap()
                .id,
            "a"
        );
    }

    #[test]
    fn pick_round_robin_cycles() {
        let proxies = vec![
            mk_proxy("a", "alive", 0, true),
            mk_proxy("b", "alive", 0, true),
        ];
        let mut counter = 0;
        let ids: Vec<&str> = (0..4)
            .map(|_| {
                pick(&proxies, Strategy::RoundRobin, &mut counter)
                    .unwrap()
                    .id
                    .as_str()
            })
            .collect();
        assert_eq!(ids, vec!["a", "b", "a", "b"]);
    }

    #[test]
    fn pick_least_used() {
        let proxies = vec![
            mk_proxy("a", "alive", 5, true),
            mk_proxy("b", "alive", 1, true),
        ];
        let mut counter = 0;
        assert_eq!(
            pick(&proxies, Strategy::LeastUsed, &mut counter)
                .unwrap()
                .id,
            "b"
        );
    }

    #[test]
    fn pick_empty_returns_none() {
        let mut counter = 0;
        assert!(pick(&[], Strategy::Random, &mut counter).is_none());
    }

    #[test]
    fn strategy_roundtrip() {
        for s in ["round_robin", "random", "least_used", "first_alive"] {
            assert_eq!(Strategy::parse(s).as_str(), s);
        }
        assert_eq!(Strategy::parse("bogus").as_str(), "round_robin");
    }

    #[test]
    fn machine_id_is_64_hex() {
        let mid = generate_machine_id();
        assert_eq!(mid.len(), 64);
        assert!(mid.chars().all(|c| c.is_ascii_hexdigit()));
    }
}

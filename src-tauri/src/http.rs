//! HTTP requests for the API tab. They are sent from here, not from the web
//! view, so the browser's CORS rules do not apply, and the system's trusted
//! certificates (including a company's own) are used for HTTPS.

use std::time::{Duration, Instant};

use reqwest::Method;
use serde::{Deserialize, Serialize};

/// Largest response body that is read. Anything beyond is dropped and flagged.
const MAX_BODY: usize = 5 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS: u64 = 30_000;
const MAX_TIMEOUT_MS: u64 = 120_000;

#[derive(Debug, Deserialize)]
pub struct HttpRequest {
    pub method: String,
    pub url: String,
    #[serde(default)]
    pub headers: Vec<(String, String)>,
    pub body: Option<String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Debug, Serialize)]
pub struct HttpResponse {
    pub status: u16,
    pub status_text: String,
    pub headers: Vec<(String, String)>,
    /// Response text. Empty when the body is binary.
    pub body: String,
    /// Bytes received (before any cut at the size limit).
    pub size: u64,
    pub ms: u64,
    pub truncated: bool,
    pub binary: bool,
    /// The address that answered, which differs from the request after redirects.
    pub final_url: String,
}

/// Check a request before sending it. Only plain http and https addresses are allowed.
fn validate(req: &HttpRequest) -> Result<Method, String> {
    let method = match req.method.to_ascii_uppercase().as_str() {
        "GET" => Method::GET,
        "POST" => Method::POST,
        "PUT" => Method::PUT,
        "PATCH" => Method::PATCH,
        "DELETE" => Method::DELETE,
        "HEAD" => Method::HEAD,
        "OPTIONS" => Method::OPTIONS,
        other => return Err(format!("Unsupported method: {other}")),
    };
    let url = req.url.trim();
    if url.is_empty() {
        return Err("The address is empty.".into());
    }
    let lower = url.to_ascii_lowercase();
    if !(lower.starts_with("http://") || lower.starts_with("https://")) {
        return Err("The address must start with http:// or https://".into());
    }
    Ok(method)
}

/// Follow redirects only within the same site (same scheme, host and port).
/// Otherwise a secret in a custom header (an API key) or in the address would be
/// sent to whatever host a redirect points at. The redirect answer itself is
/// returned, so the user sees where it pointed. At most 10 hops.
fn redirect_policy() -> reqwest::redirect::Policy {
    reqwest::redirect::Policy::custom(|attempt| {
        if attempt.previous().len() >= 10 {
            return attempt.error("too many redirects");
        }
        let same_site = attempt.previous().last().map_or(false, |prev| same_origin(prev, attempt.url()));
        if same_site { attempt.follow() } else { attempt.stop() }
    })
}

fn same_origin(a: &reqwest::Url, b: &reqwest::Url) -> bool {
    a.scheme() == b.scheme() && a.host_str() == b.host_str() && a.port_or_known_default() == b.port_or_known_default()
}

/// A short, plain explanation for a failed request.
fn explain(e: &reqwest::Error) -> String {
    if e.is_timeout() {
        return "The server took too long to answer (timed out).".into();
    }
    if e.is_builder() {
        return format!("The request could not be built: {e}");
    }
    let mut chain = String::new();
    let mut src: Option<&(dyn std::error::Error + 'static)> = Some(e);
    while let Some(s) = src {
        let text = s.to_string();
        if !chain.contains(&text) {
            if !chain.is_empty() {
                chain.push_str(": ");
            }
            chain.push_str(&text);
        }
        src = s.source();
    }
    let lower = chain.to_ascii_lowercase();
    let hint = if lower.contains("certificate") || lower.contains("tls") || lower.contains("ssl") {
        " (the HTTPS certificate was not accepted)"
    } else if lower.contains("dns") || lower.contains("lookup") || lower.contains("resolve") {
        " (the host name was not found)"
    } else if e.is_connect() {
        " (could not connect; is the server running?)"
    } else {
        ""
    };
    format!("{chain}{hint}")
}

pub async fn send(req: HttpRequest) -> Result<HttpResponse, String> {
    let method = validate(&req)?;
    let timeout = Duration::from_millis(req.timeout_ms.unwrap_or(DEFAULT_TIMEOUT_MS).clamp(1, MAX_TIMEOUT_MS));
    let client = reqwest::Client::builder()
        .user_agent(concat!("Kiln/", env!("CARGO_PKG_VERSION")))
        .timeout(timeout)
        .redirect(redirect_policy())
        .build()
        .map_err(|e| explain(&e))?;

    let mut rb = client.request(method, req.url.trim());
    for (k, v) in &req.headers {
        if !k.trim().is_empty() {
            rb = rb.header(k.trim(), v);
        }
    }
    if let Some(body) = req.body.filter(|b| !b.is_empty()) {
        rb = rb.body(body);
    }

    let started = Instant::now();
    let mut resp = rb.send().await.map_err(|e| explain(&e))?;
    let status = resp.status();
    let final_url = resp.url().to_string();
    let headers = resp
        .headers()
        .iter()
        .map(|(k, v)| (k.to_string(), String::from_utf8_lossy(v.as_bytes()).into_owned()))
        .collect();

    let mut bytes: Vec<u8> = Vec::new();
    let mut size: u64 = 0;
    let mut truncated = false;
    while let Some(chunk) = resp.chunk().await.map_err(|e| explain(&e))? {
        size += chunk.len() as u64;
        if bytes.len() < MAX_BODY {
            let room = MAX_BODY - bytes.len();
            bytes.extend_from_slice(&chunk[..chunk.len().min(room)]);
        }
        if size as usize > MAX_BODY {
            truncated = true;
        }
    }
    let ms = started.elapsed().as_millis() as u64;

    // A cut in the middle of a multi-byte character is not binary: trim to the last whole one.
    let text = match std::str::from_utf8(&bytes) {
        Ok(t) => Some(t.to_string()),
        Err(e) if truncated && e.error_len().is_none() => {
            Some(String::from_utf8_lossy(&bytes[..e.valid_up_to()]).into_owned())
        }
        Err(_) => None,
    };
    let binary = text.is_none() || bytes.contains(&0);
    Ok(HttpResponse {
        status: status.as_u16(),
        status_text: status.canonical_reason().unwrap_or("").to_string(),
        headers,
        body: if binary { String::new() } else { text.unwrap_or_default() },
        size,
        ms,
        truncated,
        binary,
        final_url,
    })
}

#[tauri::command]
pub async fn http_send(request: HttpRequest) -> Result<HttpResponse, String> {
    send(request).await
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;

    fn req(method: &str, url: &str) -> HttpRequest {
        HttpRequest { method: method.into(), url: url.into(), headers: vec![], body: None, timeout_ms: Some(5000) }
    }

    /// Serve exactly one canned response on a free local port; returns the port and a handle
    /// that yields the raw request the server received.
    fn serve_once(response: &'static [u8]) -> (u16, std::thread::JoinHandle<String>) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let h = std::thread::spawn(move || {
            let (mut s, _) = listener.accept().unwrap();
            let mut buf = vec![0u8; 8192];
            let n = s.read(&mut buf).unwrap();
            s.write_all(response).unwrap();
            String::from_utf8_lossy(&buf[..n]).into_owned()
        });
        (port, h)
    }

    #[test]
    fn rejects_bad_requests() {
        assert!(validate(&req("TRACE", "http://x")).is_err());
        assert!(validate(&req("GET", "")).is_err());
        assert!(validate(&req("GET", "file:///etc/passwd")).is_err());
        assert!(validate(&req("GET", "ftp://x")).is_err());
        assert!(validate(&req("get", "HTTP://localhost")).is_ok());
    }

    #[test]
    fn sends_and_reads_a_json_answer() {
        let (port, h) = serve_once(b"HTTP/1.1 201 Created\r\nContent-Type: application/json\r\nContent-Length: 11\r\nConnection: close\r\n\r\n{\"id\":42}\n\n");
        let mut r = req("POST", &format!("http://127.0.0.1:{port}/users?x=1"));
        r.headers = vec![("X-Test".into(), "yes".into())];
        r.body = Some("{\"a\":1}".into());
        let res = tauri::async_runtime::block_on(send(r)).unwrap();
        assert_eq!(res.status, 201);
        assert_eq!(res.status_text, "Created");
        assert!(res.body.starts_with("{\"id\":42}"));
        assert!(!res.binary && !res.truncated);
        assert!(res.headers.iter().any(|(k, v)| k == "content-type" && v == "application/json"));
        let seen = h.join().unwrap();
        assert!(seen.starts_with("POST /users?x=1 HTTP/1.1"));
        assert!(seen.to_ascii_lowercase().contains("x-test: yes"));
        assert!(seen.contains("{\"a\":1}"));
    }

    #[test]
    fn flags_binary_bodies() {
        let (port, _h) = serve_once(b"HTTP/1.1 200 OK\r\nContent-Length: 4\r\nConnection: close\r\n\r\n\x00\xff\xfe\x01");
        let res = tauri::async_runtime::block_on(send(req("GET", &format!("http://127.0.0.1:{port}/")))).unwrap();
        assert!(res.binary);
        assert_eq!(res.size, 4);
        assert!(res.body.is_empty());
    }

    #[test]
    fn does_not_follow_a_redirect_to_another_host() {
        let (port, h) = serve_once(b"HTTP/1.1 302 Found\r\nLocation: http://localhost:1/steal\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
        let mut r = req("GET", &format!("http://127.0.0.1:{port}/"));
        r.headers = vec![("X-Api-Key".into(), "secret".into())];
        let res = tauri::async_runtime::block_on(send(r)).unwrap();
        assert_eq!(res.status, 302);
        assert!(res.final_url.starts_with(&format!("http://127.0.0.1:{port}")));
        h.join().unwrap();
    }

    #[test]
    fn same_origin_compares_scheme_host_and_port() {
        let u = |s: &str| reqwest::Url::parse(s).unwrap();
        assert!(same_origin(&u("https://a.com/x"), &u("https://a.com:443/y")));
        assert!(!same_origin(&u("https://a.com/"), &u("http://a.com/")));
        assert!(!same_origin(&u("https://a.com/"), &u("https://b.com/")));
        assert!(!same_origin(&u("http://a.com/"), &u("http://a.com:8080/")));
    }

    #[test]
    fn explains_a_refused_connection() {
        // Port 1 is almost never open.
        let err = tauri::async_runtime::block_on(send(req("GET", "http://127.0.0.1:1/"))).unwrap_err();
        assert!(err.contains("connect"), "{err}");
    }
}

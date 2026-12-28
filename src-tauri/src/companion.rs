use crate::actions::audio;
use crate::actions::soundboard::SoundboardHandle;
use crate::actions::{emit_state_update, emit_toast, execute_action, KeyStateEvent, ToastEvent};
use crate::config;
use crate::config::schema::{Action, AudioCommand, MediaCommand, NumpadKey, ObsCommand};
use crate::hud::HudController;
use crate::state::{AppState, FrontendStateSnapshot};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::net::{Ipv4Addr, SocketAddr, UdpSocket};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::sync::{broadcast, watch};
use tokio::time::timeout;
use tokio_tungstenite::tungstenite::handshake::derive_accept_key;
use tokio_tungstenite::tungstenite::protocol::frame::coding::CloseCode;
use tokio_tungstenite::tungstenite::protocol::{CloseFrame, Role};
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::WebSocketStream;

const EMBEDDED_PWA_ICON: &[u8] = include_bytes!("../icons/128x128@2x.png");

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct LocalIpInfo {
    pub ip: String,
    pub adapter_name: String,
    #[serde(default)]
    pub description: String,
    pub is_primary: bool,
    pub is_virtual: bool,
    #[serde(default)]
    pub is_usb_tether: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct MobileRuntimeStatus {
    pub running: bool,
    pub port: u16,
    pub connected_clients: usize,
    pub last_error: Option<String>,
    pub ips: Vec<LocalIpInfo>,
}

fn is_virtual_adapter_name(name: &str, desc: &str) -> bool {
    let combined = format!("{name} {desc}").to_ascii_lowercase();
    combined.contains("vethernet")
        || combined.contains("wsl")
        || combined.contains("hyper-v")
        || combined.contains("virtualbox")
        || combined.contains("vmware")
        || combined.contains("docker")
        || combined.contains("loopback")
        || combined.contains("zerotier")
        || combined.contains("radmin")
        || combined.contains("hamachi")
        || combined.contains("bluetooth")
}

/// Detects Android (RNDIS / USB NCM) and iPhone/iPad (Apple Mobile Device Ethernet)
/// USB Tethering network adapters on Windows.
pub fn is_usb_tethering_adapter(name: &str, desc: &str, ip: &str, is_virtual: bool) -> bool {
    if is_virtual {
        return false;
    }
    let combined = format!("{name} {desc}").to_ascii_lowercase();
    if combined.contains("rndis")
        || combined.contains("apple mobile device")
        || combined.contains("usb ncm")
        || combined.contains("mobile usb")
        || combined.contains("android")
        || combined.contains("iphone")
        || combined.contains("ipad")
        || combined.contains("tether")
    {
        return true;
    }
    // Common default subnets used by iOS Personal Hotspot (172.20.10.x) & Android USB Tether (192.168.42.x)
    ip.starts_with("172.20.10.") || ip.starts_with("192.168.42.")
}

fn detect_primary_outbound_ipv4() -> Option<Ipv4Addr> {
    for target in ["1.1.1.1:80", "192.168.1.1:80", "10.0.0.1:80"] {
        if let Ok(sock) = UdpSocket::bind("0.0.0.0:0") {
            if sock.connect(target).is_ok() {
                if let Ok(SocketAddr::V4(v4)) = sock.local_addr() {
                    let ip = *v4.ip();
                    if !ip.is_loopback() && !ip.is_unspecified() && !ip.is_link_local() {
                        return Some(ip);
                    }
                }
            }
        }
    }
    None
}

#[cfg(windows)]
pub fn list_local_ipv4_adapters() -> Vec<LocalIpInfo> {
    use windows::Win32::Foundation::ERROR_BUFFER_OVERFLOW;
    use windows::Win32::NetworkManagement::IpHelper::{
        GetAdaptersAddresses, GAA_FLAG_SKIP_ANYCAST, GAA_FLAG_SKIP_DNS_SERVER,
        GAA_FLAG_SKIP_MULTICAST, IP_ADAPTER_ADDRESSES_LH,
    };
    use windows::Win32::Networking::WinSock::{AF_INET, SOCKADDR_IN};

    let primary_ip = detect_primary_outbound_ipv4();
    let mut results: Vec<LocalIpInfo> = Vec::new();
    let mut seen = std::collections::HashSet::new();

    unsafe {
        let flags = GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST | GAA_FLAG_SKIP_DNS_SERVER;
        let mut buf_len: u32 = 16 * 1024;
        let mut buffer: Vec<u8> = vec![0u8; buf_len as usize];

        let mut ret = GetAdaptersAddresses(
            AF_INET.0 as u32,
            flags,
            None,
            Some(buffer.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH),
            &mut buf_len,
        );
        if ret == ERROR_BUFFER_OVERFLOW.0 {
            buffer.resize(buf_len as usize, 0);
            ret = GetAdaptersAddresses(
                AF_INET.0 as u32,
                flags,
                None,
                Some(buffer.as_mut_ptr() as *mut IP_ADAPTER_ADDRESSES_LH),
                &mut buf_len,
            );
        }

        if ret == 0 {
            let mut ptr = buffer.as_ptr() as *const IP_ADAPTER_ADDRESSES_LH;
            while !ptr.is_null() {
                let adapter = &*ptr;
                // IfOperStatusUp == 1
                if adapter.OperStatus.0 == 1 {
                    let adapter_name = adapter
                        .FriendlyName
                        .to_string()
                        .unwrap_or_else(|_| "Network".into());
                    let description = adapter
                        .Description
                        .to_string()
                        .unwrap_or_default();
                    let is_virtual = is_virtual_adapter_name(&adapter_name, &description);

                    let mut uni = adapter.FirstUnicastAddress;
                    while !uni.is_null() {
                        let addr = &*uni;
                        let sa = addr.Address.lpSockaddr;
                        if !sa.is_null() && (*sa).sa_family == AF_INET {
                            let sin = &*(sa as *const SOCKADDR_IN);
                            let ip_bytes = sin.sin_addr.S_un.S_addr.to_ne_bytes();
                            let ip = Ipv4Addr::from(ip_bytes);
                            if !ip.is_loopback() && !ip.is_unspecified() && !ip.is_link_local() {
                                let ip_str = ip.to_string();
                                if seen.insert(ip_str.clone()) {
                                    let is_usb_tether = is_usb_tethering_adapter(
                                        &adapter_name,
                                        &description,
                                        &ip_str,
                                        is_virtual,
                                    );
                                    results.push(LocalIpInfo {
                                        ip: ip_str,
                                        adapter_name: adapter_name.clone(),
                                        description: description.clone(),
                                        is_primary: primary_ip == Some(ip),
                                        is_virtual,
                                        is_usb_tether,
                                    });
                                }
                            }
                        }
                        uni = addr.Next;
                    }
                }
                ptr = adapter.Next;
            }
        }
    }

    if let Some(p_ip) = primary_ip {
        let p_str = p_ip.to_string();
        if seen.insert(p_str.clone()) {
            results.push(LocalIpInfo {
                ip: p_str,
                adapter_name: "Primary LAN".into(),
                description: String::new(),
                is_primary: true,
                is_virtual: false,
                is_usb_tether: false,
            });
        }
    }

    results.sort_by(|a, b| {
        b.is_primary
            .cmp(&a.is_primary)
            .then_with(|| b.is_usb_tether.cmp(&a.is_usb_tether))
            .then_with(|| a.is_virtual.cmp(&b.is_virtual))
            .then_with(|| a.adapter_name.cmp(&b.adapter_name))
    });

    if results.is_empty() {
        results.push(LocalIpInfo {
            ip: "127.0.0.1".into(),
            adapter_name: "Localhost".into(),
            description: String::new(),
            is_primary: true,
            is_virtual: true,
            is_usb_tether: false,
        });
    }
    results
}

#[cfg(not(windows))]
pub fn list_local_ipv4_adapters() -> Vec<LocalIpInfo> {
    let ip = detect_primary_outbound_ipv4()
        .map(|a| a.to_string())
        .unwrap_or_else(|| "127.0.0.1".into());
    vec![LocalIpInfo {
        ip,
        adapter_name: "Primary LAN".into(),
        description: String::new(),
        is_primary: true,
        is_virtual: false,
        is_usb_tether: false,
    }]
}

pub fn normalize_token(raw: &str) -> String {
    raw.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_uppercase())
        .collect()
}

/// Constant-time comparison of normalized pairing tokens (case-insensitive, ignores dashes/spaces).
pub fn verify_mobile_token(expected: &str, provided: &str) -> bool {
    let a = normalize_token(expected);
    let b = normalize_token(provided);
    if a.len() < 6 || a.len() != b.len() {
        return false;
    }
    let mut diff: u8 = 0;
    for (x, y) in a.bytes().zip(b.bytes()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Strips sensitive desktop secrets (OBS WebSocket password & Mobile pairing token) before
/// transmitting snapshots over LAN WebSocket.
pub fn sanitize_snapshot_for_mobile(mut snap: FrontendStateSnapshot) -> FrontendStateSnapshot {
    snap.config.settings.obs.password.clear();
    snap.config.settings.mobile.token.clear();
    snap
}

struct RunningServer {
    port: u16,
    token: String,
    shutdown_tx: watch::Sender<bool>,
}

pub struct MobileServerController {
    broadcast_tx: broadcast::Sender<String>,
    running: Arc<AtomicBool>,
    connected_clients: Arc<AtomicUsize>,
    active: Mutex<Option<RunningServer>>,
}

impl MobileServerController {
    pub fn new() -> Self {
        let (broadcast_tx, _) = broadcast::channel(64);
        Self {
            broadcast_tx,
            running: Arc::new(AtomicBool::new(false)),
            connected_clients: Arc::new(AtomicUsize::new(0)),
            active: Mutex::new(None),
        }
    }

    pub fn connected_count(&self) -> usize {
        self.connected_clients.load(Ordering::Relaxed)
    }

    pub fn is_running(&self) -> bool {
        self.running.load(Ordering::Relaxed)
    }

    pub fn broadcast_state(&self, snapshot: &FrontendStateSnapshot) {
        if self.connected_count() == 0 {
            return;
        }
        let sanitized = sanitize_snapshot_for_mobile(snapshot.clone());
        if let Ok(text) = serde_json::to_string(&json!({
            "type": "state",
            "snapshot": sanitized,
        })) {
            let _ = self.broadcast_tx.send(text);
        }
    }

    pub fn broadcast_key_state(&self, ev: &KeyStateEvent) {
        if self.connected_count() == 0 {
            return;
        }
        if let Ok(text) = serde_json::to_string(&json!({
            "type": "key_state",
            "key": ev.key,
            "pressed": ev.pressed,
        })) {
            let _ = self.broadcast_tx.send(text);
        }
    }

    pub fn broadcast_toast(&self, ev: &ToastEvent) {
        if self.connected_count() == 0 {
            return;
        }
        if let Ok(text) = serde_json::to_string(&json!({
            "type": "toast",
            "kind": ev.kind,
            "message": ev.message,
        })) {
            let _ = self.broadcast_tx.send(text);
        }
    }

    pub fn update_runtime_status(&self, state: &AppState, port: u16, last_error: Option<String>) {
        let ips = list_local_ipv4_adapters();
        let status = MobileRuntimeStatus {
            running: self.is_running(),
            port,
            connected_clients: self.connected_count(),
            last_error,
            ips,
        };
        if let Ok(mut rt) = state.runtime.write() {
            rt.mobile_status = status;
        }
        state.refresh_mobile_keyboard_pause();
    }

    /// Synchronizes the LAN Companion server lifecycle with `config.settings.mobile`.
    /// Restarts cleanly if `port` or `token` changed (immediately revoking old phone sessions).
    pub fn sync_from_config(
        self: &Arc<Self>,
        app: &AppHandle,
        state: &Arc<AppState>,
        soundboard: &SoundboardHandle,
        hud: &Arc<HudController>,
    ) {
        let mobile_cfg = state
            .config
            .read()
            .map(|c| c.settings.mobile.clone())
            .unwrap_or_default();

        let mut guard = match self.active.lock() {
            Ok(g) => g,
            Err(_) => return,
        };

        if !mobile_cfg.enabled {
            if let Some(prev) = guard.take() {
                let _ = prev.shutdown_tx.send(true);
            }
            self.running.store(false, Ordering::Relaxed);
            self.connected_clients.store(0, Ordering::Relaxed);
            drop(guard);
            self.update_runtime_status(state, mobile_cfg.port, None);
            return;
        }

        if let Some(ref cur) = *guard {
            if cur.port == mobile_cfg.port
                && normalize_token(&cur.token) == normalize_token(&mobile_cfg.token)
                && self.is_running()
            {
                drop(guard);
                self.update_runtime_status(state, mobile_cfg.port, None);
                return;
            }
        }

        // Stop previous listener & disconnect old clients before binding new port/token
        if let Some(prev) = guard.take() {
            let _ = prev.shutdown_tx.send(true);
        }

        let (shutdown_tx, shutdown_rx) = watch::channel(false);
        *guard = Some(RunningServer {
            port: mobile_cfg.port,
            token: mobile_cfg.token.clone(),
            shutdown_tx,
        });
        drop(guard);

        let controller = Arc::clone(self);
        let app_c = app.clone();
        let state_c = Arc::clone(state);
        let sb_c = soundboard.clone();
        let hud_c = Arc::clone(hud);
        let port = mobile_cfg.port;
        let token = mobile_cfg.token.clone();

        tauri::async_runtime::spawn(async move {
            controller
                .run_server_loop(app_c, state_c, sb_c, hud_c, port, token, shutdown_rx)
                .await;
        });
    }

    pub fn stop(&self) {
        if let Ok(mut guard) = self.active.lock() {
            if let Some(prev) = guard.take() {
                let _ = prev.shutdown_tx.send(true);
            }
        }
        self.running.store(false, Ordering::Relaxed);
        self.connected_clients.store(0, Ordering::Relaxed);
    }

    async fn run_server_loop(
        self: Arc<Self>,
        app: AppHandle,
        state: Arc<AppState>,
        soundboard: SoundboardHandle,
        hud: Arc<HudController>,
        port: u16,
        token: String,
        mut shutdown_rx: watch::Receiver<bool>,
    ) {
        let bind_addr = format!("0.0.0.0:{port}");
        let listener = match TcpListener::bind(&bind_addr).await {
            Ok(l) => l,
            Err(e) => {
                self.running.store(false, Ordering::Relaxed);
                self.update_runtime_status(
                    &state,
                    port,
                    Some(format!("Port {port} unavailable: {e}")),
                );
                emit_state_update(&app, &state);
                return;
            }
        };

        self.running.store(true, Ordering::Relaxed);
        self.update_runtime_status(&state, port, None);
        emit_state_update(&app, &state);

        loop {
            tokio::select! {
                changed = shutdown_rx.changed() => {
                    if changed.is_err() || *shutdown_rx.borrow() {
                        break;
                    }
                }
                accepted = listener.accept() => {
                    let Ok((stream, _peer)) = accepted else {
                        continue;
                    };
                    let _ = stream.set_nodelay(true);
                    let controller_c = Arc::clone(&self);
                    let app_c = app.clone();
                    let state_c = Arc::clone(&state);
                    let sb_c = soundboard.clone();
                    let hud_c = Arc::clone(&hud);
                    let token_c = token.clone();
                    let shut_c = shutdown_rx.clone();

                    tauri::async_runtime::spawn(async move {
                        handle_connection(
                            stream,
                            controller_c,
                            app_c,
                            state_c,
                            sb_c,
                            hud_c,
                            port,
                            token_c,
                            shut_c,
                        )
                        .await;
                    });
                }
            }
        }

        // Only clear running flag if no newer server replaced us
        let is_still_ours = self
            .active
            .lock()
            .ok()
            .map(|g| g.as_ref().map(|r| r.port == port && r.token == token).unwrap_or(false))
            .unwrap_or(false);
        if is_still_ours {
            self.running.store(false, Ordering::Relaxed);
            self.update_runtime_status(&state, port, None);
            emit_state_update(&app, &state);
        }
    }
}

struct ParsedHttpRequest {
    method: String,
    path: String,
    query: HashMap<String, String>,
    headers: HashMap<String, String>,
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Ok(h1), Ok(h2)) = (
                std::str::from_utf8(&bytes[i + 1..i + 2])
                    .map_err(|_| ())
                    .and_then(|s| u8::from_str_radix(s, 16).map_err(|_| ())),
                std::str::from_utf8(&bytes[i + 2..i + 3])
                    .map_err(|_| ())
                    .and_then(|s| u8::from_str_radix(s, 16).map_err(|_| ())),
            ) {
                out.push((h1 << 4) | h2);
                i += 3;
                continue;
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn parse_http_head(raw: &[u8]) -> Option<ParsedHttpRequest> {
    let text = std::str::from_utf8(raw).ok()?;
    let mut lines = text.split("\r\n");
    let first = lines.next()?;
    let mut parts = first.split_whitespace();
    let method = parts.next()?.to_string();
    let target = parts.next()?;

    let (raw_path, raw_query) = match target.split_once('?') {
        Some((p, q)) => (p, Some(q)),
        None => (target, None),
    };

    let mut query = HashMap::new();
    if let Some(q) = raw_query {
        for pair in q.split('&') {
            if pair.is_empty() {
                continue;
            }
            if let Some((k, v)) = pair.split_once('=') {
                query.insert(percent_decode(k), percent_decode(v));
            } else {
                query.insert(percent_decode(pair), String::new());
            }
        }
    }

    let mut headers = HashMap::new();
    for line in lines {
        if line.is_empty() {
            break;
        }
        if let Some((k, v)) = line.split_once(':') {
            headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
        }
    }

    Some(ParsedHttpRequest {
        method,
        path: percent_decode(raw_path),
        query,
        headers,
    })
}

async fn read_http_request(stream: &mut TcpStream) -> Option<ParsedHttpRequest> {
    let mut buf = Vec::with_capacity(2048);
    let mut tmp = [0u8; 1024];
    loop {
        if buf.len() > 16 * 1024 {
            return None;
        }
        let n = timeout(Duration::from_secs(5), stream.read(&mut tmp))
            .await
            .ok()?
            .ok()?;
        if n == 0 {
            return None;
        }
        buf.extend_from_slice(&tmp[..n]);
        if let Some(pos) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            return parse_http_head(&buf[..pos + 4]);
        }
    }
}

async fn write_http_response(
    stream: &mut TcpStream,
    status: &str,
    content_type: &str,
    cache_control: &str,
    body: &[u8],
) {
    let header = format!(
        "HTTP/1.1 {status}\r\nContent-Type: {content_type}\r\nContent-Length: {}\r\nCache-Control: {cache_control}\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes()).await;
    let _ = stream.write_all(body).await;
    let _ = stream.flush().await;
}

fn guess_mime(path: &str) -> &'static str {
    let lower = path.to_ascii_lowercase();
    if lower.ends_with(".html") {
        "text/html; charset=utf-8"
    } else if lower.ends_with(".js") || lower.ends_with(".mjs") {
        "application/javascript; charset=utf-8"
    } else if lower.ends_with(".css") {
        "text/css; charset=utf-8"
    } else if lower.ends_with(".svg") {
        "image/svg+xml"
    } else if lower.ends_with(".png") {
        "image/png"
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        "image/jpeg"
    } else if lower.ends_with(".webp") {
        "image/webp"
    } else if lower.ends_with(".gif") {
        "image/gif"
    } else if lower.ends_with(".ico") {
        "image/x-icon"
    } else if lower.ends_with(".json") {
        "application/json; charset=utf-8"
    } else {
        "application/octet-stream"
    }
}

fn resolve_frontend_asset(app: &AppHandle, rel_path: &str) -> Option<(Vec<u8>, String)> {
    let clean = rel_path.trim_start_matches('/');
    if clean.is_empty() || clean.contains("..") || clean.contains('\\') {
        return None;
    }

    // 1. Embedded Tauri production bundle asset resolver (works from standalone .exe / installer)
    if let Some(asset) = app.asset_resolver().get(clean.to_string()) {
        return Some((asset.bytes, asset.mime_type));
    }

    // 2. Fallback to local `dist/` folder (for `pnpm tauri dev` or tests)
    let candidates = [
        PathBuf::from("dist").join(clean),
        PathBuf::from("../dist").join(clean),
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("../dist")
            .join(clean),
    ];
    for path in candidates {
        if let Ok(bytes) = std::fs::read(&path) {
            return Some((bytes, guess_mime(clean).to_string()));
        }
    }
    None
}

fn inject_mobile_pwa_head(html: &str, token_query: Option<&str>) -> String {
    let manifest_href = match token_query {
        Some(tok) if !tok.is_empty() => format!("/manifest.json?token={tok}"),
        _ => "/manifest.json".to_string(),
    };
    let inject = format!(
        concat!(
            r##"<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />"##,
            r##"<meta name="apple-mobile-web-app-capable" content="yes" />"##,
            r##"<meta name="mobile-web-app-capable" content="yes" />"##,
            r##"<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />"##,
            r##"<meta name="theme-color" content="#0c0e14" />"##,
            r##"<link rel="apple-touch-icon" href="/icon-256.png" />"##,
            r##"<link rel="manifest" href="{}" />"##,
            r##"<script>window.__NUMDECK_MOBILE__=true;</script>"##
        ),
        manifest_href
    );
    if let Some(idx) = html.find("</head>") {
        let mut out = String::with_capacity(html.len() + inject.len());
        out.push_str(&html[..idx]);
        out.push_str(&inject);
        out.push_str(&html[idx..]);
        out
    } else {
        format!("{inject}{html}")
    }
}

#[allow(clippy::too_many_arguments)]
async fn handle_connection(
    mut stream: TcpStream,
    controller: Arc<MobileServerController>,
    app: AppHandle,
    state: Arc<AppState>,
    soundboard: SoundboardHandle,
    hud: Arc<HudController>,
    port: u16,
    expected_token: String,
    shutdown_rx: watch::Receiver<bool>,
) {
    let Some(req) = read_http_request(&mut stream).await else {
        return;
    };

    if req.method != "GET" && req.method != "HEAD" {
        write_http_response(
            &mut stream,
            "405 Method Not Allowed",
            "text/plain",
            "no-store",
            b"Method Not Allowed",
        )
        .await;
        return;
    }

    let provided_token = req
        .query
        .get("token")
        .map(String::as_str)
        .or_else(|| req.headers.get("x-numdeck-token").map(String::as_str))
        .unwrap_or("");

    // ── WebSocket Upgrade (/ws?token=...) ──
    if req.path == "/ws" {
        let is_ws = req
            .headers
            .get("upgrade")
            .map(|v| v.eq_ignore_ascii_case("websocket"))
            .unwrap_or(false);
        let ws_key = req.headers.get("sec-websocket-key").cloned();

        if !is_ws || ws_key.is_none() {
            write_http_response(
                &mut stream,
                "400 Bad Request",
                "text/plain",
                "no-store",
                b"Expected WebSocket upgrade",
            )
            .await;
            return;
        }

        if !verify_mobile_token(&expected_token, provided_token) {
            write_http_response(
                &mut stream,
                "401 Unauthorized",
                "application/json",
                "no-store",
                br#"{"error":"Invalid or expired pairing token"}"#,
            )
            .await;
            return;
        }

        let accept = derive_accept_key(ws_key.unwrap().as_bytes());
        let upgrade_resp = format!(
            "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n"
        );
        if stream.write_all(upgrade_resp.as_bytes()).await.is_err() {
            return;
        }
        let _ = stream.flush().await;

        let ws = WebSocketStream::from_raw_socket(stream, Role::Server, None).await;
        handle_ws_session(ws, controller, app, state, soundboard, hud, port, shutdown_rx).await;
        return;
    }

    // ── Public Health Check ──
    if req.path == "/api/health" {
        write_http_response(
            &mut stream,
            "200 OK",
            "application/json; charset=utf-8",
            "no-store",
            br#"{"ok":true,"app":"NumDeck Wann"}"#,
        )
        .await;
        return;
    }

    // ── Token Verification Endpoint ──
    if req.path == "/api/verify" {
        if verify_mobile_token(&expected_token, provided_token) {
            write_http_response(
                &mut stream,
                "200 OK",
                "application/json; charset=utf-8",
                "no-store",
                br#"{"ok":true}"#,
            )
            .await;
        } else {
            write_http_response(
                &mut stream,
                "401 Unauthorized",
                "application/json; charset=utf-8",
                "no-store",
                br#"{"ok":false}"#,
            )
            .await;
        }
        return;
    }

    // ── PWA Manifest & App Icon ──
    if req.path == "/manifest.json" {
        let start_url = if verify_mobile_token(&expected_token, provided_token) {
            format!("/?window=mobile&token={}", normalize_token(provided_token))
        } else {
            "/?window=mobile".to_string()
        };
        let manifest = json!({
            "name": "NumDeck Mobile",
            "short_name": "NumDeck",
            "description": "Touch Stream Deck Companion for NumDeck Wann",
            "start_url": start_url,
            "display": "standalone",
            "orientation": "any",
            "background_color": "#0c0e14",
            "theme_color": "#0c0e14",
            "icons": [
                {
                    "src": "/icon-256.png",
                    "sizes": "256x256",
                    "type": "image/png",
                    "purpose": "any maskable"
                }
            ]
        });
        let body = manifest.to_string();
        write_http_response(
            &mut stream,
            "200 OK",
            "application/manifest+json; charset=utf-8",
            "no-store",
            body.as_bytes(),
        )
        .await;
        return;
    }

    if req.path == "/icon-256.png" || req.path == "/favicon.ico" {
        write_http_response(
            &mut stream,
            "200 OK",
            "image/png",
            "public, max-age=86400",
            EMBEDDED_PWA_ICON,
        )
        .await;
        return;
    }

    // ── Authenticated Local Custom & Extracted App Icons (/api/icon/<file>) ──
    if let Some(file_name) = req.path.strip_prefix("/api/icon/") {
        if !verify_mobile_token(&expected_token, provided_token) {
            write_http_response(
                &mut stream,
                "401 Unauthorized",
                "text/plain",
                "no-store",
                b"Unauthorized",
            )
            .await;
            return;
        }
        if file_name.is_empty()
            || file_name.contains('/')
            || file_name.contains('\\')
            || file_name.contains("..")
        {
            write_http_response(
                &mut stream,
                "400 Bad Request",
                "text/plain",
                "no-store",
                b"Invalid icon filename",
            )
            .await;
            return;
        }
        let icon_path = config::icons_dir().join(file_name);
        if let Ok(bytes) = std::fs::read(&icon_path) {
            write_http_response(
                &mut stream,
                "200 OK",
                guess_mime(file_name),
                "private, max-age=3600",
                &bytes,
            )
            .await;
        } else {
            write_http_response(
                &mut stream,
                "404 Not Found",
                "text/plain",
                "no-store",
                b"Icon not found",
            )
            .await;
        }
        return;
    }

    // ── Mobile SPA Entry HTML (/ or /mobile or /index.html) ──
    if req.path == "/" || req.path == "/mobile" || req.path == "/index.html" {
        let valid_tok = verify_mobile_token(&expected_token, provided_token)
            .then(|| normalize_token(provided_token));
        let html = resolve_frontend_asset(&app, "index.html")
            .and_then(|(b, _)| String::from_utf8(b).ok())
            .unwrap_or_else(|| {
                "<!doctype html><html><head><title>NumDeck Mobile</title></head><body><h2>NumDeck frontend bundle not built yet (run pnpm build).</h2></body></html>".to_string()
            });
        let injected = inject_mobile_pwa_head(&html, valid_tok.as_deref());
        write_http_response(
            &mut stream,
            "200 OK",
            "text/html; charset=utf-8",
            "no-store",
            injected.as_bytes(),
        )
        .await;
        return;
    }

    // ── Static Frontend Assets (/assets/*, /favicon.svg) ──
    if let Some((bytes, mime)) = resolve_frontend_asset(&app, &req.path) {
        let cache = if req.path.starts_with("/assets/") {
            "public, max-age=31536000, immutable"
        } else {
            "public, max-age=3600"
        };
        write_http_response(&mut stream, "200 OK", &mime, cache, &bytes).await;
        return;
    }

    write_http_response(
        &mut stream,
        "404 Not Found",
        "text/plain",
        "no-store",
        b"Not Found",
    )
    .await;
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case")]
enum MobileClientMsg {
    Ping,
    TriggerKey { key: NumpadKey },
    KeyHoldStart { key: NumpadKey },
    KeyHoldStop { key: NumpadKey },
    SwitchProfile { profile_id: String },
    SwitchPage { page_index: usize },
    EnterFolder { folder_id: String },
    ExitFolder { #[serde(default)] to_root: bool },
    SetDeckActive { active: bool },
    SetDisableKeyboard { disabled: bool },
    SetAudioVolume { app_id: Option<String>, volume: u8 },
    ToggleAudioMute { app_id: Option<String> },
    ToggleMicMute,
    SelectAudioApp { app_id: Option<String> },
    MediaControl { command: MediaCommand },
}

#[allow(clippy::too_many_arguments)]
async fn handle_ws_session(
    mut ws: WebSocketStream<TcpStream>,
    controller: Arc<MobileServerController>,
    app: AppHandle,
    state: Arc<AppState>,
    soundboard: SoundboardHandle,
    hud: Arc<HudController>,
    port: u16,
    mut shutdown_rx: watch::Receiver<bool>,
) {
    let count = controller.connected_clients.fetch_add(1, Ordering::Relaxed) + 1;
    controller.update_runtime_status(&state, port, None);
    state.obs_refresh_notify.notify_one();
    emit_state_update(&app, &state);

    // Notify Desktop UI immediately when a phone connects
    let (is_id, kb_paused) = (
        state
            .config
            .read()
            .map(|c| c.settings.language.eq_ignore_ascii_case("id"))
            .unwrap_or(false),
        state.mobile_keyboard_paused.load(Ordering::Relaxed),
    );
    let _ = app.emit(
        "numdeck://toast",
        ToastEvent {
            kind: "success".into(),
            message: if is_id {
                if kb_paused {
                    format!("HP tersambung ({count}) — fungsi keyboard dimatikan sementara (Khusus HP)")
                } else {
                    format!("HP tersambung ke NumDeck ({count} perangkat)")
                }
            } else if kb_paused {
                format!(
                    "Mobile connected ({count}) — keyboard shortcuts paused (Mobile-Only)"
                )
            } else {
                format!(
                    "Mobile connected to NumDeck ({count} device{})",
                    if count > 1 { "s" } else { "" }
                )
            },
        },
    );

    // Immediately push current sanitized state snapshot to the newly connected mobile client
    let initial = sanitize_snapshot_for_mobile(state.build_snapshot());
    if let Ok(init_json) = serde_json::to_string(&json!({
        "type": "state",
        "snapshot": initial,
    })) {
        if ws.send(Message::Text(init_json.into())).await.is_err() {
            cleanup_ws_client(&controller, &app, &state, port);
            return;
        }
    }

    let mut rx = controller.broadcast_tx.subscribe();
    let mut hold_task: Option<(NumpadKey, tauri::async_runtime::JoinHandle<()>)> = None;

    loop {
        tokio::select! {
            changed = shutdown_rx.changed() => {
                if changed.is_err() || *shutdown_rx.borrow() {
                    let _ = ws.send(Message::Close(Some(CloseFrame {
                        code: CloseCode::Policy,
                        reason: "Server stopped or token rotated".into(),
                    }))).await;
                    break;
                }
            }
            bcast = rx.recv() => {
                match bcast {
                    Ok(text) => {
                        if ws.send(Message::Text(text.into())).await.is_err() {
                            break;
                        }
                    }
                    Err(broadcast::error::RecvError::Lagged(_)) => {
                        let fresh = sanitize_snapshot_for_mobile(state.build_snapshot());
                        if let Ok(txt) = serde_json::to_string(&json!({"type":"state","snapshot":fresh})) {
                            let _ = ws.send(Message::Text(txt.into())).await;
                        }
                    }
                    Err(broadcast::error::RecvError::Closed) => break,
                }
            }
            incoming = ws.next() => {
                let Some(Ok(msg)) = incoming else {
                    break;
                };
                match msg {
                    Message::Close(_) => break,
                    Message::Ping(payload) => {
                        let _ = ws.send(Message::Pong(payload)).await;
                    }
                    Message::Text(text) => {
                        let Ok(cmd) = serde_json::from_str::<MobileClientMsg>(&text) else {
                            continue;
                        };
                        match cmd {
                            MobileClientMsg::Ping => {
                                let _ = ws.send(Message::Text(r#"{"type":"pong"}"#.into())).await;
                            }
                            MobileClientMsg::KeyHoldStart { key } => {
                                if let Some((_, prev)) = hold_task.take() {
                                    prev.abort();
                                }
                                let app_c = app.clone();
                                let state_c = Arc::clone(&state);
                                let sb_c = soundboard.clone();
                                let hud_c = Arc::clone(&hud);
                                let ctrl_c = Arc::clone(&controller);
                                let handle = tauri::async_runtime::spawn(async move {
                                    // Fire once immediately, then repeat if repeatable while finger stays held
                                    fire_mobile_key(&app_c, &state_c, &sb_c, &hud_c, &ctrl_c, key).await;
                                    let is_repeatable = state_c
                                        .resolve_key_binding(key)
                                        .map(|b| {
                                            b.repeat_on_hold
                                                || matches!(
                                                    b.action,
                                                    Action::AudioControl {
                                                        command: AudioCommand::VolumeUp
                                                            | AudioCommand::VolumeDown,
                                                        ..
                                                    } | Action::ObsAction {
                                                        command: ObsCommand::AdjustInputVolume { .. }
                                                    }
                                                )
                                        })
                                        .unwrap_or(false);
                                    if !is_repeatable {
                                        return;
                                    }
                                    tokio::time::sleep(Duration::from_millis(320)).await;
                                    for _ in 0..80 {
                                        fire_mobile_key(&app_c, &state_c, &sb_c, &hud_c, &ctrl_c, key).await;
                                        tokio::time::sleep(Duration::from_millis(140)).await;
                                    }
                                });
                                hold_task = Some((key, handle));
                            }
                            MobileClientMsg::KeyHoldStop { key } => {
                                if let Some((held_key, prev)) = hold_task.take() {
                                    if held_key == key {
                                        prev.abort();
                                    } else {
                                        hold_task = Some((held_key, prev));
                                    }
                                }
                            }
                            other => {
                                dispatch_mobile_command(
                                    other,
                                    &app,
                                    &state,
                                    &soundboard,
                                    &hud,
                                    &controller,
                                )
                                .await;
                            }
                        }
                    }
                    _ => {}
                }
            }
        }
    }

    if let Some((_, prev)) = hold_task.take() {
        prev.abort();
    }
    cleanup_ws_client(&controller, &app, &state, port);
}

fn cleanup_ws_client(
    controller: &MobileServerController,
    app: &AppHandle,
    state: &AppState,
    port: u16,
) {
    let prev = controller.connected_clients.load(Ordering::Relaxed);
    let remaining = if prev > 0 {
        controller
            .connected_clients
            .fetch_sub(1, Ordering::Relaxed)
            .saturating_sub(1)
    } else {
        0
    };
    let was_kb_paused = state.mobile_keyboard_paused.load(Ordering::Relaxed);
    controller.update_runtime_status(state, port, None);
    let resumed_kb = was_kb_paused && !state.mobile_keyboard_paused.load(Ordering::Relaxed);
    emit_state_update(app, state);

    let is_id = state
        .config
        .read()
        .map(|c| c.settings.language.eq_ignore_ascii_case("id"))
        .unwrap_or(false);
    let _ = app.emit(
        "numdeck://toast",
        ToastEvent {
            kind: "info".into(),
            message: if is_id {
                if remaining > 0 {
                    format!("1 HP terputus (tersisa {remaining})")
                } else if resumed_kb {
                    "Koneksi HP terputus — fungsi keyboard aktif kembali".into()
                } else {
                    "Koneksi HP terputus".into()
                }
            } else if remaining > 0 {
                format!("1 mobile disconnected ({remaining} remaining)")
            } else if resumed_kb {
                "Mobile disconnected — keyboard shortcuts resumed".into()
            } else {
                "Mobile disconnected".into()
            },
        },
    );
}

async fn fire_mobile_key(
    app: &AppHandle,
    state: &Arc<AppState>,
    soundboard: &SoundboardHandle,
    hud: &Arc<HudController>,
    controller: &Arc<MobileServerController>,
    key: NumpadKey,
) {
    // Handle reserved NumLock toggle slot even while Deck is OFF (allows turning Deck ON/OFF)
    if key == NumpadKey::NumLock && !state.is_numlock_slot_free() {
        let press_ev = KeyStateEvent { key, pressed: true };
        let _ = app.emit("numdeck://key-state", press_ev.clone());
        controller.broadcast_key_state(&press_ev);
        let app_rel = app.clone();
        let ctrl_rel = Arc::clone(controller);
        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(Duration::from_millis(145)).await;
            let rel_ev = KeyStateEvent {
                key,
                pressed: false,
            };
            let _ = app_rel.emit("numdeck://key-state", rel_ev.clone());
            ctrl_rel.broadcast_key_state(&rel_ev);
        });

        let next = !state.deck_active.load(Ordering::Relaxed);
        crate::commands::apply_deck_active_state(app, state, hud, next);
        return;
    }

    // Enforce master Deck ON/OFF for all mobile action tiles!
    if !state.should_execute_interactive_key(key) {
        return;
    }

    let press_ev = KeyStateEvent { key, pressed: true };
    let _ = app.emit("numdeck://key-state", press_ev.clone());
    controller.broadcast_key_state(&press_ev);

    let app_rel = app.clone();
    let ctrl_rel = Arc::clone(controller);
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(145)).await;
        let rel_ev = KeyStateEvent {
            key,
            pressed: false,
        };
        let _ = app_rel.emit("numdeck://key-state", rel_ev.clone());
        ctrl_rel.broadcast_key_state(&rel_ev);
    });

    if let Some(binding) = state.resolve_key_binding(key) {
        if !matches!(binding.action, Action::None) {
            if let Err(err) = execute_action(
                app.clone(),
                Arc::clone(state),
                soundboard.clone(),
                Arc::clone(hud),
                binding.action,
            )
            .await
            {
                emit_toast(app, "error", err);
            }
        }
    }
}

async fn dispatch_mobile_command(
    cmd: MobileClientMsg,
    app: &AppHandle,
    state: &Arc<AppState>,
    soundboard: &SoundboardHandle,
    hud: &Arc<HudController>,
    controller: &Arc<MobileServerController>,
) {
    match cmd {
        MobileClientMsg::TriggerKey { key } => {
            fire_mobile_key(app, state, soundboard, hud, controller, key).await;
        }
        MobileClientMsg::SwitchProfile { profile_id } => {
            let changed = {
                let Ok(cfg) = state.config.read() else { return };
                let Ok(mut rt) = state.runtime.write() else { return };
                if cfg.profiles.iter().any(|p| p.id == profile_id) {
                    rt.active_profile_id = profile_id;
                    rt.active_page_index = 0;
                    rt.folder_stack.clear();
                    rt.manual_profile_override = true;
                    true
                } else {
                    false
                }
            };
            if changed {
                state.refresh_bound_mask();
                emit_state_update(app, state);
                hud.trigger_auto_peek(app, state);
            }
        }
        MobileClientMsg::SwitchPage { page_index } => {
            {
                let Ok(cfg) = state.config.read() else { return };
                let Ok(mut rt) = state.runtime.write() else { return };
                if let Some(profile) = cfg.profiles.iter().find(|p| p.id == rt.active_profile_id) {
                    rt.active_page_index = page_index.min(profile.pages.len().saturating_sub(1));
                    rt.folder_stack.clear();
                }
            }
            state.refresh_bound_mask();
            emit_state_update(app, state);
        }
        MobileClientMsg::EnterFolder { folder_id } => {
            let opened = {
                let Ok(cfg) = state.config.read() else { return };
                let Ok(mut rt) = state.runtime.write() else { return };
                let ok = cfg
                    .profiles
                    .iter()
                    .find(|p| p.id == rt.active_profile_id)
                    .map(|p| p.folders.contains_key(&folder_id))
                    .unwrap_or(false);
                if ok {
                    rt.folder_stack.push(folder_id);
                }
                ok
            };
            if opened {
                state.refresh_bound_mask();
                emit_state_update(app, state);
            }
        }
        MobileClientMsg::ExitFolder { to_root } => {
            {
                let Ok(mut rt) = state.runtime.write() else { return };
                if to_root {
                    rt.folder_stack.clear();
                } else {
                    rt.folder_stack.pop();
                }
            }
            state.refresh_bound_mask();
            emit_state_update(app, state);
        }
        MobileClientMsg::SetDeckActive { active } => {
            crate::commands::apply_deck_active_state(app, state, hud, active);
        }
        MobileClientMsg::SetDisableKeyboard { disabled } => {
            let is_id = if let Ok(mut cfg) = state.config.write() {
                cfg.settings.mobile.disable_keyboard_when_connected = disabled;
                let _ = crate::config::save_config(&cfg);
                cfg.settings.language.eq_ignore_ascii_case("id")
            } else {
                false
            };
            state.refresh_mobile_keyboard_pause();
            emit_state_update(app, state);
            emit_toast(
                app,
                "info",
                if is_id {
                    if disabled {
                        "Mode Khusus HP aktif — tombol keyboard dinonaktifkan"
                    } else {
                        "Tombol keyboard diaktifkan kembali"
                    }
                } else if disabled {
                    "Mobile-Only enabled — physical keyboard paused"
                } else {
                    "Physical keyboard shortcuts re-enabled"
                },
            );
        }
        MobileClientMsg::SetAudioVolume { app_id, volume } => {
            let vol = volume.min(100);
            if let Some(id) = app_id.filter(|s| !s.trim().is_empty()) {
                if let Ok(Ok((status, sessions))) =
                    tokio::task::spawn_blocking(move || audio::set_app_volume(&id, vol)).await
                {
                    if let Ok(mut rt) = state.runtime.write() {
                        rt.mic_muted = status.mic_muted;
                        rt.speaker_muted = status.speaker_muted;
                        rt.speaker_volume = status.speaker_volume;
                        rt.audio_sessions = sessions;
                    }
                    emit_state_update(app, state);
                }
            } else if let Ok(Ok(status)) =
                tokio::task::spawn_blocking(move || audio::set_speaker_volume(vol)).await
            {
                if let Ok(mut rt) = state.runtime.write() {
                    rt.mic_muted = status.mic_muted;
                    rt.speaker_muted = status.speaker_muted;
                    rt.speaker_volume = status.speaker_volume;
                }
                emit_state_update(app, state);
            }
        }
        MobileClientMsg::ToggleAudioMute { app_id } => {
            if let Some(id) = app_id.filter(|s| !s.trim().is_empty()) {
                if let Ok(Ok((status, sessions))) =
                    tokio::task::spawn_blocking(move || audio::toggle_app_mute(&id)).await
                {
                    if let Ok(mut rt) = state.runtime.write() {
                        rt.mic_muted = status.mic_muted;
                        rt.speaker_muted = status.speaker_muted;
                        rt.speaker_volume = status.speaker_volume;
                        rt.audio_sessions = sessions;
                    }
                    emit_state_update(app, state);
                }
            } else if let Ok(Ok(status)) =
                tokio::task::spawn_blocking(audio::toggle_speaker_mute).await
            {
                if let Ok(mut rt) = state.runtime.write() {
                    rt.mic_muted = status.mic_muted;
                    rt.speaker_muted = status.speaker_muted;
                    rt.speaker_volume = status.speaker_volume;
                }
                emit_state_update(app, state);
            }
        }
        MobileClientMsg::ToggleMicMute => {
            if let Ok(Ok(status)) = tokio::task::spawn_blocking(audio::toggle_mic_mute).await {
                if let Ok(mut rt) = state.runtime.write() {
                    rt.mic_muted = status.mic_muted;
                    rt.speaker_muted = status.speaker_muted;
                    rt.speaker_volume = status.speaker_volume;
                }
                emit_state_update(app, state);
            }
        }
        MobileClientMsg::SelectAudioApp { app_id } => {
            let normalized = app_id
                .map(|s| s.trim().to_ascii_lowercase())
                .filter(|s| !s.is_empty());
            if let Ok((status, sessions)) =
                tokio::task::spawn_blocking(audio::query_full_audio_snapshot).await
            {
                if let Ok(mut rt) = state.runtime.write() {
                    rt.mic_muted = status.mic_muted;
                    rt.speaker_muted = status.speaker_muted;
                    rt.speaker_volume = status.speaker_volume;
                    rt.selected_audio_app = normalized.filter(|sel| {
                        sessions.iter().any(|s| s.app_id.eq_ignore_ascii_case(sel))
                    });
                    rt.audio_sessions = sessions;
                }
                emit_state_update(app, state);
            }
        }
        MobileClientMsg::MediaControl { command } => {
            // Dispatch asynchronously so rapid Previous/Next taps never stall the WS loop
            // and never wipe Now Playing with None while YouTube/Spotify switches tracks.
            crate::actions::media_session::mark_media_transport_activity();
            let app_c = app.clone();
            let state_c = Arc::clone(state);
            tauri::async_runtime::spawn(async move {
                let _ = tokio::task::spawn_blocking(move || {
                    if !crate::actions::media_session::try_send_smtc_command(command) {
                        crate::actions::input::send_media_command(command);
                    }
                })
                .await;

                for delay_ms in [160u64, 650u64] {
                    tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                    if let Ok(Some(next_np)) =
                        tokio::task::spawn_blocking(crate::actions::media_session::query_now_playing)
                            .await
                    {
                        let changed = if let Ok(mut rt) = state_c.runtime.write() {
                            if rt.now_playing.as_ref() != Some(&next_np) {
                                rt.now_playing = Some(next_np);
                                true
                            } else {
                                false
                            }
                        } else {
                            false
                        };
                        if changed {
                            emit_state_update(&app_c, &state_c);
                        }
                    }
                }
            });
        }
        MobileClientMsg::Ping
        | MobileClientMsg::KeyHoldStart { .. }
        | MobileClientMsg::KeyHoldStop { .. } => {}
    }
}

/// Prompts Windows UAC to add an inbound private-network Windows Firewall rule for the
/// Mobile Remote TCP port (explicitly triggered only when the user clicks the button in Settings).
#[cfg(windows)]
pub fn open_windows_firewall_port(port: u16) -> Result<(), String> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::ShellExecuteW;
    use windows::Win32::UI::WindowsAndMessaging::SW_HIDE;

    let verb: Vec<u16> = OsStr::new("runas").encode_wide().chain(Some(0)).collect();
    let file: Vec<u16> = OsStr::new("netsh.exe")
        .encode_wide()
        .chain(Some(0))
        .collect();
    let params_str = format!(
        r#"advfirewall firewall add rule name="NumDeck Mobile Remote (TCP {port})" dir=in action=allow protocol=TCP localport={port} profile=private,public"#
    );
    let params: Vec<u16> = OsStr::new(&params_str)
        .encode_wide()
        .chain(Some(0))
        .collect();

    let h = unsafe {
        ShellExecuteW(
            None,
            PCWSTR(verb.as_ptr()),
            PCWSTR(file.as_ptr()),
            PCWSTR(params.as_ptr()),
            PCWSTR::null(),
            SW_HIDE,
        )
    };
    if (h.0 as isize) <= 32 {
        return Err("Windows Firewall elevation was cancelled or failed".into());
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn open_windows_firewall_port(_port: u16) -> Result<(), String> {
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::default_starter_config;

    #[test]
    fn mobile_token_verification_handles_case_dashes_and_rejects_invalid() {
        assert!(verify_mobile_token("K7M9P4X2", "k7m9-p4x2"));
        assert!(verify_mobile_token("K7M9P4X2", " K7M9 P4X2 "));
        assert!(!verify_mobile_token("K7M9P4X2", "K7M9P4X3"));
        assert!(!verify_mobile_token("K7M9P4X2", ""));
        assert!(!verify_mobile_token("SHORT", "SHORT"));
    }

    #[test]
    fn sanitizes_secrets_before_sending_snapshot_to_mobile() {
        let mut cfg = default_starter_config();
        cfg.settings.obs.password = "super-secret-obs-pass".into();
        cfg.settings.mobile.token = "K7M9P4X2".into();
        let state = AppState::new(cfg, false);
        let snap = sanitize_snapshot_for_mobile(state.build_snapshot());
        assert!(snap.config.settings.obs.password.is_empty());
        assert!(snap.config.settings.mobile.token.is_empty());
    }

    #[test]
    fn lists_at_least_one_local_ipv4_address_and_parses_http_request() {
        let ips = list_local_ipv4_adapters();
        assert!(!ips.is_empty());
        assert!(ips.iter().any(|i| i.is_primary));

        let raw = b"GET /ws?token=K7M9-P4X2&v=1 HTTP/1.1\r\nHost: 192.168.1.5:8765\r\nUpgrade: websocket\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n";
        let req = parse_http_head(raw).expect("parse http head");
        assert_eq!(req.method, "GET");
        assert_eq!(req.path, "/ws");
        assert_eq!(req.query.get("token").map(String::as_str), Some("K7M9-P4X2"));
        assert_eq!(
            req.headers.get("upgrade").map(String::as_str),
            Some("websocket")
        );

        let html = "<!doctype html><html><head><title>NumDeck</title></head><body></body></html>";
        let injected = inject_mobile_pwa_head(html, Some("K7M9P4X2"));
        assert!(injected.contains(r#"href="/manifest.json?token=K7M9P4X2""#));
        assert!(injected.contains("window.__NUMDECK_MOBILE__=true;"));
    }

    #[test]
    fn detects_android_and_iphone_usb_tethering_adapters() {
        assert!(is_usb_tethering_adapter(
            "Ethernet 3",
            "Remote NDIS based Internet Sharing Device",
            "192.168.42.129",
            false
        ));
        assert!(is_usb_tethering_adapter(
            "Ethernet 2",
            "Apple Mobile Device Ethernet",
            "172.20.10.2",
            false
        ));
        assert!(is_usb_tethering_adapter(
            "Ethernet 4",
            "USB NCM Host Device",
            "192.168.137.5",
            false
        ));
        assert!(!is_usb_tethering_adapter(
            "Wi-Fi",
            "Intel(R) Wi-Fi 6E AX211",
            "192.168.0.245",
            false
        ));
        assert!(!is_usb_tethering_adapter(
            "vEthernet (WSL)",
            "Hyper-V Virtual Ethernet Adapter",
            "172.20.10.1",
            true
        ));
    }
}

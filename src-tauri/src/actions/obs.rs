use crate::config::schema::{Action, AppConfig, ObsCommand, ObsSettings};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::time::timeout;
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ObsInputInfo {
    pub name: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ObsSceneItemInfo {
    pub id: i64,
    pub source_name: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ObsFilterInfo {
    pub name: String,
    pub kind: String,
    pub enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ObsMetadata {
    pub obs_version: String,
    pub ws_version: String,
    pub current_scene: Option<String>,
    pub current_preview_scene: Option<String>,
    pub studio_mode_enabled: bool,
    pub scenes: Vec<String>,
    pub inputs: Vec<ObsInputInfo>,
    pub transitions: Vec<String>,
    pub current_transition: Option<String>,
    pub profiles: Vec<String>,
    pub current_profile: Option<String>,
    pub scene_collections: Vec<String>,
    pub current_scene_collection: Option<String>,
    pub hotkeys: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct ObsLiveStatus {
    pub connected: bool,
    pub streaming: bool,
    pub recording: bool,
    pub recording_paused: bool,
    pub record_seconds: u64,
    pub stream_seconds: u64,
    pub replay_buffer_active: bool,
    pub virtual_cam_active: bool,
    pub studio_mode_enabled: bool,
    pub current_scene: Option<String>,
    pub current_preview_scene: Option<String>,
    pub muted_inputs: HashMap<String, bool>,
    pub scene_items_enabled: HashMap<String, HashMap<String, bool>>,
    pub filters_enabled: HashMap<String, HashMap<String, bool>>,
}

#[derive(Debug, Clone, Default)]
pub struct ObsWatchTargets {
    pub has_any_obs: bool,
    pub inputs: HashSet<String>,
    pub scene_item_scenes: HashSet<String>,
    pub filters: HashSet<(String, String)>,
}

fn scan_action_for_obs_targets(action: &Action, targets: &mut ObsWatchTargets) {
    match action {
        Action::ObsAction { command } => {
            targets.has_any_obs = true;
            match command {
                ObsCommand::ToggleInputMute { input_name }
                | ObsCommand::SetInputMute { input_name, .. } => {
                    let trimmed = input_name.trim();
                    if !trimmed.is_empty() {
                        targets.inputs.insert(trimmed.to_string());
                    }
                }
                ObsCommand::ToggleSceneItem { scene_name, .. }
                | ObsCommand::SetSceneItemEnabled { scene_name, .. } => {
                    targets
                        .scene_item_scenes
                        .insert(scene_name.trim().to_string());
                }
                ObsCommand::ToggleSourceFilter {
                    source_name,
                    filter_name,
                }
                | ObsCommand::SetSourceFilterEnabled {
                    source_name,
                    filter_name,
                    ..
                } => {
                    let f = filter_name.trim();
                    if !f.is_empty() {
                        targets
                            .filters
                            .insert((source_name.trim().to_string(), f.to_string()));
                    }
                }
                _ => {}
            }
        }
        Action::MultiAction { steps } => {
            for step in steps {
                scan_action_for_obs_targets(&step.action, targets);
            }
        }
        _ => {}
    }
}

pub fn collect_obs_watch_targets(cfg: &AppConfig) -> ObsWatchTargets {
    let mut targets = ObsWatchTargets::default();
    for profile in &cfg.profiles {
        for page in &profile.pages {
            for binding in page.bindings.values() {
                scan_action_for_obs_targets(&binding.action, &mut targets);
            }
        }
        for folder in profile.folders.values() {
            for binding in folder.bindings.values() {
                scan_action_for_obs_targets(&binding.action, &mut targets);
            }
        }
    }
    targets
}

/// Connects directly in a single WebSocket session (fast timeout when OBS is closed) and
/// fetches all live streamer states (Stream/Rec + duration, Replay Buffer, Virtual Cam,
/// Studio Mode, active/preview scenes, and watched input mute / scene item / filter states).
pub async fn fetch_obs_live_status(
    settings: &ObsSettings,
    targets: &ObsWatchTargets,
) -> ObsLiveStatus {
    let mut ws = match connect_and_identify_with_timeout(settings, Duration::from_millis(900)).await
    {
        Ok(ws) => ws,
        Err(_) => return ObsLiveStatus::default(),
    };

    let mut status = ObsLiveStatus {
        connected: true,
        ..Default::default()
    };

    if let Ok(stream) = send_obs_request(&mut ws, "GetStreamStatus", None).await {
        status.streaming = stream["outputActive"].as_bool().unwrap_or(false);
        let ms = stream["outputDuration"].as_u64().unwrap_or(0);
        status.stream_seconds = if status.streaming { ms / 1000 } else { 0 };
    }

    if let Ok(rec) = send_obs_request(&mut ws, "GetRecordStatus", None).await {
        status.recording = rec["outputActive"].as_bool().unwrap_or(false);
        status.recording_paused = rec["outputPaused"].as_bool().unwrap_or(false);
        let ms = rec["outputDuration"].as_u64().unwrap_or(0);
        status.record_seconds = if status.recording { ms / 1000 } else { 0 };
    }

    if let Ok(replay) = send_obs_request(&mut ws, "GetReplayBufferStatus", None).await {
        status.replay_buffer_active = replay["outputActive"].as_bool().unwrap_or(false);
    }

    if let Ok(vcam) = send_obs_request(&mut ws, "GetVirtualCamStatus", None).await {
        status.virtual_cam_active = vcam["outputActive"].as_bool().unwrap_or(false);
    }

    if let Ok(studio) = send_obs_request(&mut ws, "GetStudioModeEnabled", None).await {
        status.studio_mode_enabled = studio["studioModeEnabled"].as_bool().unwrap_or(false);
    }

    if let Ok(scene_data) = send_obs_request(&mut ws, "GetSceneList", None).await {
        status.current_scene = scene_data["currentProgramSceneName"]
            .as_str()
            .map(|s| s.to_string());
        status.current_preview_scene = scene_data["currentPreviewSceneName"]
            .as_str()
            .map(|s| s.to_string());
    }

    for input_name in &targets.inputs {
        if let Ok(mute) = send_obs_request(
            &mut ws,
            "GetInputMute",
            Some(json!({ "inputName": input_name })),
        )
        .await
        {
            if let Some(m) = mute["inputMuted"].as_bool() {
                status.muted_inputs.insert(input_name.clone(), m);
            }
        }
    }

    for scene_key in &targets.scene_item_scenes {
        let resolved_scene = if scene_key.is_empty() {
            status.current_scene.clone()
        } else {
            Some(scene_key.clone())
        };
        if let Some(scene_name) = resolved_scene {
            if let Ok(items_data) = send_obs_request(
                &mut ws,
                "GetSceneItemList",
                Some(json!({ "sceneName": scene_name })),
            )
            .await
            {
                let mut map = HashMap::new();
                if let Some(arr) = items_data["sceneItems"].as_array() {
                    for item in arr {
                        if let Some(name) = item["sourceName"].as_str() {
                            let enabled = item["sceneItemEnabled"].as_bool().unwrap_or(true);
                            map.insert(name.to_string(), enabled);
                        }
                    }
                }
                status.scene_items_enabled.insert(scene_key.clone(), map);
            }
        }
    }

    for (source_key, filter_name) in &targets.filters {
        let resolved_source = if source_key.is_empty() {
            status.current_scene.clone()
        } else {
            Some(source_key.clone())
        };
        if let Some(source_name) = resolved_source {
            if let Ok(filter_data) = send_obs_request(
                &mut ws,
                "GetSourceFilter",
                Some(json!({ "sourceName": source_name, "filterName": filter_name })),
            )
            .await
            {
                if let Some(enabled) = filter_data["filterEnabled"].as_bool() {
                    status
                        .filters_enabled
                        .entry(source_key.clone())
                        .or_default()
                        .insert(filter_name.clone(), enabled);
                }
            }
        }
    }

    let _ = ws.close(None).await;
    status
}

/// Computes OBS WebSocket v5 authentication response string:
/// `base64(sha256(base64(sha256(password + salt)) + challenge))`
pub fn compute_obs_auth(password: &str, salt: &str, challenge: &str) -> String {
    let mut h1 = Sha256::new();
    h1.update(password.as_bytes());
    h1.update(salt.as_bytes());
    let secret = BASE64.encode(h1.finalize());

    let mut h2 = Sha256::new();
    h2.update(secret.as_bytes());
    h2.update(challenge.as_bytes());
    BASE64.encode(h2.finalize())
}

/// Clamps an OBS audio gain in decibels to the valid OBS WebSocket v5 range (`-100.0..=26.0`).
pub fn clamp_obs_db(db: f64) -> f64 {
    if !db.is_finite() {
        return -100.0;
    }
    db.clamp(-100.0, 26.0)
}

/// Computes the next input volume in dB given OBS's current dB reading and a delta.
/// When an OBS input is muted to `-inf` / `None`, raising volume starts gently from `-60 dB`
/// so the audio becomes audible cleanly rather than staying buried near `-96 dB`.
pub fn next_adjusted_obs_db(current_db: Option<f64>, delta_db: f64) -> f64 {
    let base = match current_db {
        Some(v) if v.is_finite() && v > -99.5 => v,
        _ => {
            if delta_db > 0.0 {
                -60.0
            } else {
                -100.0
            }
        }
    };
    clamp_obs_db(base + delta_db)
}

fn resolve_screenshot_path(custom_path: Option<&str>) -> Result<PathBuf, String> {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let default_filename = format!("obs-screenshot-{ts}.png");

    let trimmed = custom_path.map(str::trim).filter(|s| !s.is_empty());
    let path = if let Some(raw) = trimmed {
        let p = PathBuf::from(raw);
        let ends_with_sep = raw.ends_with('\\') || raw.ends_with('/');
        if ends_with_sep || p.is_dir() {
            p.join(&default_filename)
        } else if p.extension().is_none() {
            p.with_extension("png")
        } else {
            p
        }
    } else {
        let base = dirs::picture_dir()
            .or_else(dirs::desktop_dir)
            .unwrap_or_else(|| PathBuf::from("."));
        base.join("NumDeck OBS").join(&default_filename)
    };

    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create screenshot folder: {e}"))?;
    }
    Ok(path)
}

type WsStream =
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

async fn connect_and_identify(settings: &ObsSettings) -> Result<WsStream, String> {
    connect_and_identify_with_timeout(settings, Duration::from_secs(4)).await
}

async fn connect_and_identify_with_timeout(
    settings: &ObsSettings,
    connect_timeout: Duration,
) -> Result<WsStream, String> {
    let host = settings.host.trim();
    let host = if host.is_empty() { "127.0.0.1" } else { host };
    let url = format!("ws://{host}:{}", settings.port);
    let (mut ws, _) = timeout(connect_timeout, connect_async(&url))
        .await
        .map_err(|_| format!("Timeout connecting to OBS ({url})"))?
        .map_err(|e| format!("Failed to connect to OBS ({url}): {e}"))?;

    // Expect Op 0 Hello
    let hello_msg = timeout(Duration::from_secs(4), ws.next())
        .await
        .map_err(|_| "Timeout waiting for OBS Hello".to_string())?
        .ok_or("OBS connection closed before Hello")?
        .map_err(|e| format!("OBS WS read error: {e}"))?;

    let hello_val: Value = match hello_msg {
        Message::Text(t) => serde_json::from_str(&t).map_err(|e| e.to_string())?,
        _ => return Err("Invalid OBS Hello response".into()),
    };

    let mut identify_d = json!({
        "rpcVersion": 1,
        "eventSubscriptions": 0
    });

    if let Some(auth) = hello_val.pointer("/d/authentication") {
        let challenge = auth["challenge"].as_str().unwrap_or_default();
        let salt = auth["salt"].as_str().unwrap_or_default();
        let auth_str = compute_obs_auth(&settings.password, salt, challenge);
        identify_d["authentication"] = Value::String(auth_str);
    }

    let identify = json!({
        "op": 1,
        "d": identify_d
    });
    ws.send(Message::Text(identify.to_string().into()))
        .await
        .map_err(|e| format!("Failed to send OBS Identify: {e}"))?;

    // Expect Op 2 Identified
    let id_msg = timeout(Duration::from_secs(4), ws.next())
        .await
        .map_err(|_| "Timeout authenticating with OBS".to_string())?
        .ok_or("OBS authentication rejected (check WebSocket password)")?
        .map_err(|e| format!("OBS auth error: {e}"))?;

    let id_val: Value = match id_msg {
        Message::Text(t) => serde_json::from_str(&t).map_err(|e| e.to_string())?,
        Message::Close(_) => return Err("OBS authentication failed — wrong password?".into()),
        _ => return Err("Invalid OBS Identify response".into()),
    };

    if id_val["op"].as_u64() != Some(2) {
        return Err("OBS failed to identify".into());
    }

    Ok(ws)
}

async fn send_obs_request(
    ws: &mut WsStream,
    request_type: &str,
    request_data: Option<Value>,
) -> Result<Value, String> {
    let req_id = uuid::Uuid::new_v4().to_string();
    let mut d = json!({
        "requestType": request_type,
        "requestId": req_id
    });
    if let Some(data) = request_data {
        d["requestData"] = data;
    }
    let payload = json!({
        "op": 6,
        "d": d
    });
    ws.send(Message::Text(payload.to_string().into()))
        .await
        .map_err(|e| format!("Failed to send OBS request: {e}"))?;

    loop {
        let msg = timeout(Duration::from_secs(5), ws.next())
            .await
            .map_err(|_| format!("Timeout waiting for OBS response ({request_type})"))?
            .ok_or("OBS connection closed")?
            .map_err(|e| format!("OBS read error: {e}"))?;

        if let Message::Text(text) = msg {
            let val: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
            if val["op"].as_u64() == Some(7) && val["d"]["requestId"].as_str() == Some(&req_id) {
                let ok = val["d"]["requestStatus"]["result"]
                    .as_bool()
                    .unwrap_or(false);
                if ok {
                    return Ok(val["d"]["responseData"].clone());
                } else {
                    let comment = val["d"]["requestStatus"]["comment"]
                        .as_str()
                        .unwrap_or("OBS request rejected");
                    return Err(format!("OBS error ({request_type}): {comment}"));
                }
            }
        }
    }
}

async fn resolve_target_scene(ws: &mut WsStream, scene_name: &str) -> Result<String, String> {
    let trimmed = scene_name.trim();
    if !trimmed.is_empty() {
        return Ok(trimmed.to_string());
    }
    let data = send_obs_request(ws, "GetCurrentProgramScene", None).await?;
    data["currentProgramSceneName"]
        .as_str()
        .map(|s| s.to_string())
        .ok_or_else(|| "Unable to determine active OBS scene".to_string())
}

pub async fn test_connection(settings: &ObsSettings) -> Result<String, String> {
    let mut ws = connect_and_identify(settings).await?;
    let data = send_obs_request(&mut ws, "GetVersion", None).await?;
    let _ = ws.close(None).await;
    let obs_ver = data["obsVersion"].as_str().unwrap_or("unknown");
    let ws_ver = data["obsWebSocketVersion"].as_str().unwrap_or("5.x");
    Ok(format!("OBS Studio {obs_ver} (WS {ws_ver})"))
}

pub async fn fetch_scenes(settings: &ObsSettings) -> Result<Vec<String>, String> {
    let mut ws = connect_and_identify(settings).await?;
    let data = send_obs_request(&mut ws, "GetSceneList", None).await?;
    let _ = ws.close(None).await;
    let mut scenes: Vec<String> = data["scenes"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|s| s["sceneName"].as_str().map(|n| n.to_string()))
                .collect()
        })
        .unwrap_or_default();
    // OBS returns scenes bottom-to-top; reverse so top-most scene in OBS UI appears first.
    scenes.reverse();
    Ok(scenes)
}

/// Fetches full live OBS Studio discovery metadata in a single WebSocket session.
pub async fn fetch_obs_metadata(settings: &ObsSettings) -> Result<ObsMetadata, String> {
    let mut ws = connect_and_identify(settings).await?;

    let ver = send_obs_request(&mut ws, "GetVersion", None)
        .await
        .unwrap_or_default();
    let obs_version = ver["obsVersion"].as_str().unwrap_or("unknown").to_string();
    let ws_version = ver["obsWebSocketVersion"]
        .as_str()
        .unwrap_or("5.x")
        .to_string();

    let scene_data = send_obs_request(&mut ws, "GetSceneList", None)
        .await
        .unwrap_or_default();
    let current_scene = scene_data["currentProgramSceneName"]
        .as_str()
        .map(|s| s.to_string());
    let current_preview_scene = scene_data["currentPreviewSceneName"]
        .as_str()
        .map(|s| s.to_string());
    let mut scenes: Vec<String> = scene_data["scenes"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|s| s["sceneName"].as_str().map(|n| n.to_string()))
                .collect()
        })
        .unwrap_or_default();
    scenes.reverse();

    let studio_mode_enabled = send_obs_request(&mut ws, "GetStudioModeEnabled", None)
        .await
        .ok()
        .and_then(|v| v["studioModeEnabled"].as_bool())
        .unwrap_or(false);

    let inputs: Vec<ObsInputInfo> = send_obs_request(&mut ws, "GetInputList", None)
        .await
        .ok()
        .and_then(|v| {
            v["inputs"].as_array().map(|arr| {
                arr.iter()
                    .filter_map(|item| {
                        let name = item["inputName"].as_str()?.to_string();
                        let kind = item["inputKind"].as_str().unwrap_or_default().to_string();
                        Some(ObsInputInfo { name, kind })
                    })
                    .collect()
            })
        })
        .unwrap_or_default();

    let trans_data = send_obs_request(&mut ws, "GetSceneTransitionList", None)
        .await
        .unwrap_or_default();
    let current_transition = trans_data["currentSceneTransitionName"]
        .as_str()
        .map(|s| s.to_string());
    let transitions: Vec<String> = trans_data["transitions"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|t| t["transitionName"].as_str().map(|n| n.to_string()))
                .collect()
        })
        .unwrap_or_default();

    let prof_data = send_obs_request(&mut ws, "GetProfileList", None)
        .await
        .unwrap_or_default();
    let current_profile = prof_data["currentProfileName"]
        .as_str()
        .map(|s| s.to_string());
    let profiles: Vec<String> = prof_data["profiles"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|p| p.as_str().map(|n| n.to_string()))
                .collect()
        })
        .unwrap_or_default();

    let col_data = send_obs_request(&mut ws, "GetSceneCollectionList", None)
        .await
        .unwrap_or_default();
    let current_scene_collection = col_data["currentSceneCollectionName"]
        .as_str()
        .map(|s| s.to_string());
    let scene_collections: Vec<String> = col_data["sceneCollections"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|c| c.as_str().map(|n| n.to_string()))
                .collect()
        })
        .unwrap_or_default();

    let hotkeys: Vec<String> = send_obs_request(&mut ws, "GetHotkeyList", None)
        .await
        .ok()
        .and_then(|v| {
            v["hotkeys"].as_array().map(|arr| {
                arr.iter()
                    .filter_map(|h| h.as_str().map(|n| n.to_string()))
                    .collect()
            })
        })
        .unwrap_or_default();

    let _ = ws.close(None).await;

    Ok(ObsMetadata {
        obs_version,
        ws_version,
        current_scene,
        current_preview_scene,
        studio_mode_enabled,
        scenes,
        inputs,
        transitions,
        current_transition,
        profiles,
        current_profile,
        scene_collections,
        current_scene_collection,
        hotkeys,
    })
}

pub async fn fetch_scene_items(
    settings: &ObsSettings,
    scene_name: &str,
) -> Result<Vec<ObsSceneItemInfo>, String> {
    let mut ws = connect_and_identify(settings).await?;
    let target_scene = resolve_target_scene(&mut ws, scene_name).await?;
    let data = send_obs_request(
        &mut ws,
        "GetSceneItemList",
        Some(json!({ "sceneName": target_scene })),
    )
    .await?;
    let _ = ws.close(None).await;

    let mut items: Vec<ObsSceneItemInfo> = data["sceneItems"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let id = item["sceneItemId"].as_i64()?;
                    let source_name = item["sourceName"].as_str()?.to_string();
                    let enabled = item["sceneItemEnabled"].as_bool().unwrap_or(true);
                    Some(ObsSceneItemInfo {
                        id,
                        source_name,
                        enabled,
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    items.reverse();
    Ok(items)
}

pub async fn fetch_source_filters(
    settings: &ObsSettings,
    source_name: &str,
) -> Result<Vec<ObsFilterInfo>, String> {
    let mut ws = connect_and_identify(settings).await?;
    let target = resolve_target_scene(&mut ws, source_name).await?;
    let data = send_obs_request(
        &mut ws,
        "GetSourceFilterList",
        Some(json!({ "sourceName": target })),
    )
    .await?;
    let _ = ws.close(None).await;

    let filters: Vec<ObsFilterInfo> = data["filters"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|f| {
                    let name = f["filterName"].as_str()?.to_string();
                    let kind = f["filterKind"].as_str().unwrap_or_default().to_string();
                    let enabled = f["filterEnabled"].as_bool().unwrap_or(true);
                    Some(ObsFilterInfo {
                        name,
                        kind,
                        enabled,
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(filters)
}

pub async fn execute_obs_command(
    settings: &ObsSettings,
    command: &ObsCommand,
) -> Result<String, String> {
    let mut ws = connect_and_identify(settings).await?;
    let res = match command {
        // ── Scenes & Studio Mode ──
        ObsCommand::SwitchScene { scene_name } => {
            send_obs_request(
                &mut ws,
                "SetCurrentProgramScene",
                Some(json!({ "sceneName": scene_name })),
            )
            .await?;
            format!("OBS Scene → {scene_name}")
        }
        ObsCommand::SetPreviewScene { scene_name } => {
            send_obs_request(
                &mut ws,
                "SetCurrentPreviewScene",
                Some(json!({ "sceneName": scene_name })),
            )
            .await?;
            format!("OBS Preview → {scene_name}")
        }
        ObsCommand::TriggerTransition => {
            send_obs_request(&mut ws, "TriggerStudioModeTransition", None).await?;
            "OBS Studio Transition Triggered".into()
        }
        ObsCommand::ToggleStudioMode => {
            let cur = send_obs_request(&mut ws, "GetStudioModeEnabled", None).await?;
            let enabled = cur["studioModeEnabled"].as_bool().unwrap_or(false);
            let next = !enabled;
            send_obs_request(
                &mut ws,
                "SetStudioModeEnabled",
                Some(json!({ "studioModeEnabled": next })),
            )
            .await?;
            format!("OBS Studio Mode: {}", if next { "ON" } else { "OFF" })
        }
        ObsCommand::SetTransition {
            transition_name,
            duration_ms,
        } => {
            send_obs_request(
                &mut ws,
                "SetCurrentSceneTransition",
                Some(json!({ "transitionName": transition_name })),
            )
            .await?;
            if let Some(ms) = duration_ms.filter(|&v| v > 0) {
                let _ = send_obs_request(
                    &mut ws,
                    "SetCurrentSceneTransitionDuration",
                    Some(json!({ "transitionDuration": ms })),
                )
                .await;
                format!("OBS Transition → {transition_name} ({ms}ms)")
            } else {
                format!("OBS Transition → {transition_name}")
            }
        }

        // ── Streaming & Recording ──
        ObsCommand::ToggleStream => {
            let data = send_obs_request(&mut ws, "ToggleStream", None).await?;
            let active = data["outputActive"].as_bool().unwrap_or(false);
            if active {
                "OBS Stream: LIVE".into()
            } else {
                "OBS Stream: OFFLINE".into()
            }
        }
        ObsCommand::StartStream => {
            send_obs_request(&mut ws, "StartStream", None).await?;
            "OBS Stream: STARTED".into()
        }
        ObsCommand::StopStream => {
            send_obs_request(&mut ws, "StopStream", None).await?;
            "OBS Stream: STOPPED".into()
        }
        ObsCommand::ToggleRecord => {
            let data = send_obs_request(&mut ws, "ToggleRecord", None).await?;
            let active = data["outputActive"].as_bool().unwrap_or(false);
            if active {
                "OBS Recording: STARTED".into()
            } else {
                "OBS Recording: STOPPED".into()
            }
        }
        ObsCommand::StartRecord => {
            send_obs_request(&mut ws, "StartRecord", None).await?;
            "OBS Recording: STARTED".into()
        }
        ObsCommand::StopRecord => {
            send_obs_request(&mut ws, "StopRecord", None).await?;
            "OBS Recording: STOPPED".into()
        }
        ObsCommand::ToggleRecordPause => {
            let data = send_obs_request(&mut ws, "ToggleRecordPause", None).await?;
            let paused = data["outputPaused"].as_bool();
            match paused {
                Some(true) => "OBS Recording: PAUSED".into(),
                Some(false) => "OBS Recording: RESUMED".into(),
                None => "OBS Recording: Pause Toggled".into(),
            }
        }
        ObsCommand::SplitRecordFile => {
            send_obs_request(&mut ws, "SplitRecordFile", None).await?;
            "OBS Recording: File Split".into()
        }
        ObsCommand::CreateRecordChapter { chapter_name } => {
            let payload = chapter_name
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
                .map(|name| json!({ "chapterName": name }));
            send_obs_request(&mut ws, "CreateRecordChapter", payload).await?;
            match chapter_name.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                Some(name) => format!("OBS Chapter Marker: {name}"),
                None => "OBS Chapter Marker Added".into(),
            }
        }

        // ── Replay Buffer & Virtual Camera ──
        ObsCommand::ToggleReplayBuffer => {
            let data = send_obs_request(&mut ws, "ToggleReplayBuffer", None).await?;
            let active = data["outputActive"].as_bool().unwrap_or(false);
            format!("OBS Replay Buffer: {}", if active { "ON" } else { "OFF" })
        }
        ObsCommand::SaveReplayBuffer => {
            send_obs_request(&mut ws, "SaveReplayBuffer", None).await?;
            "OBS Replay Saved!".into()
        }
        ObsCommand::ToggleVirtualCam => {
            let data = send_obs_request(&mut ws, "ToggleVirtualCam", None).await?;
            let active = data["outputActive"].as_bool().unwrap_or(false);
            format!("OBS Virtual Camera: {}", if active { "ON" } else { "OFF" })
        }

        // ── OBS Audio Mixer ──
        ObsCommand::ToggleInputMute { input_name } => {
            let data = send_obs_request(
                &mut ws,
                "ToggleInputMute",
                Some(json!({ "inputName": input_name })),
            )
            .await?;
            let muted = data["inputMuted"].as_bool().unwrap_or(false);
            format!("OBS '{input_name}': {}", if muted { "MUTED" } else { "LIVE" })
        }
        ObsCommand::SetInputMute { input_name, muted } => {
            send_obs_request(
                &mut ws,
                "SetInputMute",
                Some(json!({ "inputName": input_name, "inputMuted": muted })),
            )
            .await?;
            format!(
                "OBS '{input_name}': {}",
                if *muted { "MUTED" } else { "UNMUTED" }
            )
        }
        ObsCommand::AdjustInputVolume {
            input_name,
            delta_db,
        } => {
            let cur = send_obs_request(
                &mut ws,
                "GetInputVolume",
                Some(json!({ "inputName": input_name })),
            )
            .await?;
            let cur_db = cur["inputVolumeDb"].as_f64();
            let next_db = next_adjusted_obs_db(cur_db, *delta_db);
            send_obs_request(
                &mut ws,
                "SetInputVolume",
                Some(json!({ "inputName": input_name, "inputVolumeDb": next_db })),
            )
            .await?;
            format!("OBS '{input_name}': {next_db:.1} dB")
        }
        ObsCommand::SetInputVolume {
            input_name,
            volume_db,
        } => {
            let clamped = clamp_obs_db(*volume_db);
            send_obs_request(
                &mut ws,
                "SetInputVolume",
                Some(json!({ "inputName": input_name, "inputVolumeDb": clamped })),
            )
            .await?;
            format!("OBS '{input_name}': {clamped:.1} dB")
        }
        ObsCommand::SetInputMonitorType {
            input_name,
            monitor_type,
        } => {
            send_obs_request(
                &mut ws,
                "SetInputAudioMonitorType",
                Some(json!({ "inputName": input_name, "monitorType": monitor_type })),
            )
            .await?;
            let label = match monitor_type.as_str() {
                "OBS_MONITORING_TYPE_MONITOR_ONLY" => "Monitor Only",
                "OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT" => "Monitor & Output",
                _ => "Monitor Off",
            };
            format!("OBS '{input_name}': {label}")
        }

        // ── Sources, Scene Items, Filters, Media & Text ──
        ObsCommand::ToggleSceneItem {
            scene_name,
            item_name,
        } => {
            let target_scene = resolve_target_scene(&mut ws, scene_name).await?;
            let id_data = send_obs_request(
                &mut ws,
                "GetSceneItemId",
                Some(json!({ "sceneName": target_scene, "sourceName": item_name })),
            )
            .await?;
            let item_id = id_data["sceneItemId"]
                .as_i64()
                .ok_or("Source not found in OBS scene")?;
            let enabled_data = send_obs_request(
                &mut ws,
                "GetSceneItemEnabled",
                Some(json!({ "sceneName": target_scene, "sceneItemId": item_id })),
            )
            .await?;
            let current = enabled_data["sceneItemEnabled"].as_bool().unwrap_or(true);
            let next = !current;
            send_obs_request(
                &mut ws,
                "SetSceneItemEnabled",
                Some(json!({
                    "sceneName": target_scene,
                    "sceneItemId": item_id,
                    "sceneItemEnabled": next
                })),
            )
            .await?;
            format!("OBS '{item_name}': {}", if next { "SHOWN" } else { "HIDDEN" })
        }
        ObsCommand::SetSceneItemEnabled {
            scene_name,
            item_name,
            enabled,
        } => {
            let target_scene = resolve_target_scene(&mut ws, scene_name).await?;
            let id_data = send_obs_request(
                &mut ws,
                "GetSceneItemId",
                Some(json!({ "sceneName": target_scene, "sourceName": item_name })),
            )
            .await?;
            let item_id = id_data["sceneItemId"]
                .as_i64()
                .ok_or("Source not found in OBS scene")?;
            send_obs_request(
                &mut ws,
                "SetSceneItemEnabled",
                Some(json!({
                    "sceneName": target_scene,
                    "sceneItemId": item_id,
                    "sceneItemEnabled": enabled
                })),
            )
            .await?;
            format!(
                "OBS '{item_name}': {}",
                if *enabled { "SHOWN" } else { "HIDDEN" }
            )
        }
        ObsCommand::ToggleSourceFilter {
            source_name,
            filter_name,
        } => {
            let target = resolve_target_scene(&mut ws, source_name).await?;
            let cur = send_obs_request(
                &mut ws,
                "GetSourceFilter",
                Some(json!({ "sourceName": target, "filterName": filter_name })),
            )
            .await?;
            let enabled = cur["filterEnabled"].as_bool().unwrap_or(true);
            let next = !enabled;
            send_obs_request(
                &mut ws,
                "SetSourceFilterEnabled",
                Some(json!({
                    "sourceName": target,
                    "filterName": filter_name,
                    "filterEnabled": next
                })),
            )
            .await?;
            format!(
                "OBS Filter '{filter_name}': {}",
                if next { "ON" } else { "OFF" }
            )
        }
        ObsCommand::SetSourceFilterEnabled {
            source_name,
            filter_name,
            enabled,
        } => {
            let target = resolve_target_scene(&mut ws, source_name).await?;
            send_obs_request(
                &mut ws,
                "SetSourceFilterEnabled",
                Some(json!({
                    "sourceName": target,
                    "filterName": filter_name,
                    "filterEnabled": enabled
                })),
            )
            .await?;
            format!(
                "OBS Filter '{filter_name}': {}",
                if *enabled { "ON" } else { "OFF" }
            )
        }
        ObsCommand::MediaAction {
            input_name,
            media_action,
        } => {
            send_obs_request(
                &mut ws,
                "TriggerMediaInputAction",
                Some(json!({ "inputName": input_name, "mediaAction": media_action })),
            )
            .await?;
            let action_label = media_action
                .strip_prefix("OBS_WEBSOCKET_MEDIA_INPUT_ACTION_")
                .unwrap_or(media_action);
            format!("OBS Media '{input_name}': {action_label}")
        }
        ObsCommand::RefreshBrowserSource { input_name } => {
            send_obs_request(
                &mut ws,
                "PressInputPropertiesButton",
                Some(json!({
                    "inputName": input_name,
                    "propertyName": "refreshnocache"
                })),
            )
            .await?;
            format!("OBS Browser Refreshed: {input_name}")
        }
        ObsCommand::SetTextSource { input_name, text } => {
            send_obs_request(
                &mut ws,
                "SetInputSettings",
                Some(json!({
                    "inputName": input_name,
                    "inputSettings": { "text": text },
                    "overlay": true
                })),
            )
            .await?;
            format!("OBS Text Updated: {input_name}")
        }
        ObsCommand::TakeSourceScreenshot {
            source_name,
            file_path,
        } => {
            let target = resolve_target_scene(&mut ws, source_name).await?;
            let out_path = resolve_screenshot_path(file_path.as_deref())?;
            let out_str = out_path.to_string_lossy().to_string();
            send_obs_request(
                &mut ws,
                "SaveSourceScreenshot",
                Some(json!({
                    "sourceName": target,
                    "imageFormat": "png",
                    "imageFilePath": out_str
                })),
            )
            .await?;
            let file_name = out_path
                .file_name()
                .and_then(|n| n.to_str())
                .unwrap_or(&out_str);
            format!("OBS Screenshot Saved: {file_name}")
        }

        // ── Profiles, Collections, Hotkeys & Custom Request ──
        ObsCommand::SwitchProfile { profile_name } => {
            send_obs_request(
                &mut ws,
                "SetCurrentProfile",
                Some(json!({ "profileName": profile_name })),
            )
            .await?;
            format!("OBS Profile → {profile_name}")
        }
        ObsCommand::SwitchSceneCollection { collection_name } => {
            send_obs_request(
                &mut ws,
                "SetCurrentSceneCollection",
                Some(json!({ "sceneCollectionName": collection_name })),
            )
            .await?;
            format!("OBS Collection → {collection_name}")
        }
        ObsCommand::TriggerHotkey { hotkey_name } => {
            send_obs_request(
                &mut ws,
                "TriggerHotkeyByName",
                Some(json!({ "hotkeyName": hotkey_name })),
            )
            .await?;
            format!("OBS Hotkey: {hotkey_name}")
        }
        ObsCommand::RawRequest {
            request_type,
            request_data_json,
        } => {
            let req = request_type.trim();
            if req.is_empty() {
                return Err("OBS request_type cannot be empty".into());
            }
            let payload = match request_data_json
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                Some(raw) => {
                    let parsed: Value = serde_json::from_str(raw)
                        .map_err(|e| format!("Invalid OBS JSON payload: {e}"))?;
                    Some(parsed)
                }
                None => None,
            };
            send_obs_request(&mut ws, req, payload).await?;
            format!("OBS Request OK: {req}")
        }
    };
    let _ = ws.close(None).await;
    Ok(res)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn obs_ws_v5_auth_matches_protocol_spec_vector() {
        // Official OBS WebSocket v5 protocol specification test vector
        let auth = compute_obs_auth(
            "supersecretpassword",
            "lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=",
            "+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY=",
        );
        assert_eq!(auth, "1Ct943GAT+6YQUUX47Ia/ncufilbe6+oD6lY+5kaCu4=");
    }

    #[test]
    fn obs_db_clamping_and_silence_recovery() {
        assert_eq!(clamp_obs_db(40.0), 26.0);
        assert_eq!(clamp_obs_db(-150.0), -100.0);
        assert_eq!(clamp_obs_db(f64::NEG_INFINITY), -100.0);
        assert_eq!(clamp_obs_db(-12.5), -12.5);

        assert_eq!(next_adjusted_obs_db(Some(-10.0), 2.5), -7.5);
        assert_eq!(next_adjusted_obs_db(Some(-100.0), 3.0), -57.0);
        assert_eq!(next_adjusted_obs_db(None, 2.0), -58.0);
        assert_eq!(next_adjusted_obs_db(None, -3.0), -100.0);
    }

    #[test]
    fn obs_all_commands_roundtrip_and_legacy_compatible() {
        // Legacy 5 commands must deserialize identically
        let legacy_samples = [
            r#"{"op":"switch_scene","scene_name":"Gameplay"}"#,
            r#"{"op":"toggle_record"}"#,
            r#"{"op":"toggle_stream"}"#,
            r#"{"op":"toggle_input_mute","input_name":"Mic/Aux"}"#,
            r#"{"op":"toggle_scene_item","scene_name":"Main","item_name":"Webcam"}"#,
        ];
        for raw in legacy_samples {
            let parsed: ObsCommand = serde_json::from_str(raw).expect("parse legacy obs command");
            let encoded = serde_json::to_string(&parsed).expect("re-encode");
            let reparsed: ObsCommand = serde_json::from_str(&encoded).expect("re-parse");
            assert_eq!(parsed, reparsed);
        }

        // Full streamer command set roundtrip
        let full_set = vec![
            ObsCommand::SetPreviewScene {
                scene_name: "BRB".into(),
            },
            ObsCommand::TriggerTransition,
            ObsCommand::ToggleStudioMode,
            ObsCommand::SetTransition {
                transition_name: "Stinger".into(),
                duration_ms: Some(450),
            },
            ObsCommand::StartStream,
            ObsCommand::StopStream,
            ObsCommand::StartRecord,
            ObsCommand::StopRecord,
            ObsCommand::ToggleRecordPause,
            ObsCommand::SplitRecordFile,
            ObsCommand::CreateRecordChapter {
                chapter_name: Some("Boss Fight".into()),
            },
            ObsCommand::ToggleReplayBuffer,
            ObsCommand::SaveReplayBuffer,
            ObsCommand::ToggleVirtualCam,
            ObsCommand::SetInputMute {
                input_name: "Desktop Audio".into(),
                muted: true,
            },
            ObsCommand::AdjustInputVolume {
                input_name: "Music".into(),
                delta_db: -3.0,
            },
            ObsCommand::SetInputVolume {
                input_name: "Music".into(),
                volume_db: -18.0,
            },
            ObsCommand::SetInputMonitorType {
                input_name: "Mic/Aux".into(),
                monitor_type: "OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT".into(),
            },
            ObsCommand::SetSceneItemEnabled {
                scene_name: "".into(),
                item_name: "Facecam".into(),
                enabled: false,
            },
            ObsCommand::ToggleSourceFilter {
                source_name: "Facecam".into(),
                filter_name: "Blur".into(),
            },
            ObsCommand::SetSourceFilterEnabled {
                source_name: "Mic/Aux".into(),
                filter_name: "Noise Suppression".into(),
                enabled: true,
            },
            ObsCommand::MediaAction {
                input_name: "Intro Video".into(),
                media_action: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART".into(),
            },
            ObsCommand::RefreshBrowserSource {
                input_name: "Saweria Alert".into(),
            },
            ObsCommand::SetTextSource {
                input_name: "Status Text".into(),
                text: "BRB in 5 mins!".into(),
            },
            ObsCommand::TakeSourceScreenshot {
                source_name: "".into(),
                file_path: None,
            },
            ObsCommand::SwitchProfile {
                profile_name: "YouTube 1440p".into(),
            },
            ObsCommand::SwitchSceneCollection {
                collection_name: "Gaming Setup".into(),
            },
            ObsCommand::TriggerHotkey {
                hotkey_name: "OBSBasic.Screenshot".into(),
            },
            ObsCommand::RawRequest {
                request_type: "BroadcastCustomEvent".into(),
                request_data_json: Some(r#"{"eventData":{"hello":"numdeck"}}"#.into()),
            },
        ];

        for cmd in full_set {
            let json_str = serde_json::to_string(&cmd).expect("serialize obs cmd");
            let decoded: ObsCommand = serde_json::from_str(&json_str).expect("deserialize obs cmd");
            assert_eq!(cmd, decoded);
        }
    }

    #[test]
    fn collects_obs_watch_targets_from_config_and_multi_action() {
        let mut cfg = crate::config::default_starter_config();
        let page1 = &mut cfg.profiles[0].pages[0].bindings;
        page1.insert(
            crate::config::schema::NumpadKey::Num9,
            crate::config::schema::KeyBinding {
                label: "Go Live".into(),
                show_label: true,
                icon: crate::config::schema::KeyIcon::None,
                bg_color: "#000".into(),
                accent_color: "#fff".into(),
                text_color: "#fff".into(),
                repeat_on_hold: false,
                action: Action::MultiAction {
                    steps: vec![crate::config::schema::MultiActionStep {
                        action: Action::ObsAction {
                            command: ObsCommand::ToggleSourceFilter {
                                source_name: "Webcam".into(),
                                filter_name: "Blur".into(),
                            },
                        },
                        delay_ms: 0,
                    }],
                },
            },
        );

        let targets = collect_obs_watch_targets(&cfg);
        assert!(targets.has_any_obs);
        assert!(targets.inputs.contains("Mic/Aux"));
        assert!(targets
            .filters
            .contains(&("Webcam".to_string(), "Blur".to_string())));

        let live = ObsLiveStatus {
            connected: true,
            recording: true,
            record_seconds: 85,
            ..Default::default()
        };
        let encoded = serde_json::to_string(&live).expect("serialize ObsLiveStatus");
        let decoded: ObsLiveStatus = serde_json::from_str(&encoded).expect("deserialize ObsLiveStatus");
        assert_eq!(live, decoded);
    }

    #[tokio::test]
    async fn fetches_live_obs_status_from_ws_v5_server_and_handles_offline() {
        // 1. Offline port returns connected=false quickly
        let offline_settings = ObsSettings {
            host: "127.0.0.1".into(),
            port: 1,
            password: "".into(),
        };
        let offline = fetch_obs_live_status(&offline_settings, &ObsWatchTargets::default()).await;
        assert!(!offline.connected);

        // 2. Spin up real ephemeral OBS WebSocket v5 server
        let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
            .await
            .expect("bind ephemeral port");
        let port = listener.local_addr().expect("local addr").port();

        let salt = "testSalt123=";
        let challenge = "testChallenge456=";
        let password = "secret";
        let expected_auth = compute_obs_auth(password, salt, challenge);

        let server_task = tokio::spawn(async move {
            let (stream, _) = listener.accept().await.expect("accept");
            let mut ws = tokio_tungstenite::accept_async(stream)
                .await
                .expect("ws accept");

            // Op 0 Hello
            ws.send(Message::Text(
                json!({
                    "op": 0,
                    "d": {
                        "obsWebSocketVersion": "5.5.0",
                        "rpcVersion": 1,
                        "authentication": { "challenge": challenge, "salt": salt }
                    }
                })
                .to_string()
                .into(),
            ))
            .await
            .unwrap();

            // Expect Op 1 Identify
            if let Some(Ok(Message::Text(txt))) = ws.next().await {
                let id_req: Value = serde_json::from_str(&txt).unwrap();
                assert_eq!(id_req["op"].as_u64(), Some(1));
                assert_eq!(
                    id_req["d"]["authentication"].as_str(),
                    Some(expected_auth.as_str())
                );
            }

            // Op 2 Identified
            ws.send(Message::Text(
                json!({ "op": 2, "d": { "negotiatedRpcVersion": 1 } })
                    .to_string()
                    .into(),
            ))
            .await
            .unwrap();

            while let Some(Ok(msg)) = ws.next().await {
                if let Message::Close(_) = msg {
                    break;
                }
                if let Message::Text(txt) = msg {
                    let req: Value = serde_json::from_str(&txt).unwrap();
                    let req_type = req["d"]["requestType"].as_str().unwrap_or("");
                    let req_id = req["d"]["requestId"].as_str().unwrap_or("");

                    let resp_data = match req_type {
                        "GetStreamStatus" => json!({ "outputActive": true, "outputDuration": 3610000 }),
                        "GetRecordStatus" => json!({ "outputActive": true, "outputPaused": false, "outputDuration": 125000 }),
                        "GetReplayBufferStatus" => json!({ "outputActive": true }),
                        "GetVirtualCamStatus" => json!({ "outputActive": false }),
                        "GetStudioModeEnabled" => json!({ "studioModeEnabled": true }),
                        "GetSceneList" => json!({
                            "currentProgramSceneName": "Gameplay",
                            "currentPreviewSceneName": "BRB"
                        }),
                        "GetInputMute" => json!({ "inputMuted": true }),
                        "GetSceneItemList" => json!({
                            "sceneItems": [
                                { "sceneItemId": 1, "sourceName": "Webcam", "sceneItemEnabled": false }
                            ]
                        }),
                        "GetSourceFilter" => json!({ "filterEnabled": true }),
                        _ => json!({}),
                    };

                    let reply = json!({
                        "op": 7,
                        "d": {
                            "requestType": req_type,
                            "requestId": req_id,
                            "requestStatus": { "result": true, "code": 100 },
                            "responseData": resp_data
                        }
                    });
                    ws.send(Message::Text(reply.to_string().into()))
                        .await
                        .unwrap();
                }
            }
        });

        let settings = ObsSettings {
            host: "127.0.0.1".into(),
            port,
            password: password.into(),
        };
        let mut targets = ObsWatchTargets::default();
        targets.has_any_obs = true;
        targets.inputs.insert("Mic/Aux".into());
        targets.scene_item_scenes.insert("".into());
        targets.filters.insert(("Webcam".into(), "Blur".into()));

        let live = fetch_obs_live_status(&settings, &targets).await;
        assert!(live.connected);
        assert!(live.streaming);
        assert_eq!(live.stream_seconds, 3610);
        assert!(live.recording);
        assert!(!live.recording_paused);
        assert_eq!(live.record_seconds, 125);
        assert!(live.replay_buffer_active);
        assert!(!live.virtual_cam_active);
        assert!(live.studio_mode_enabled);
        assert_eq!(live.current_scene.as_deref(), Some("Gameplay"));
        assert_eq!(live.current_preview_scene.as_deref(), Some("BRB"));
        assert_eq!(live.muted_inputs.get("Mic/Aux").copied(), Some(true));
        assert_eq!(
            live.scene_items_enabled
                .get("")
                .and_then(|m| m.get("Webcam"))
                .copied(),
            Some(false)
        );
        assert_eq!(
            live.filters_enabled
                .get("Webcam")
                .and_then(|m| m.get("Blur"))
                .copied(),
            Some(true)
        );

        let _ = server_task.await;
    }
}

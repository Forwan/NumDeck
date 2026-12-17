use crate::config::schema::{ObsCommand, ObsSettings};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use futures_util::{SinkExt, StreamExt};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::time::Duration;
use tokio::time::timeout;
use tokio_tungstenite::connect_async;
use tokio_tungstenite::tungstenite::Message;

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

type WsStream =
    tokio_tungstenite::WebSocketStream<tokio_tungstenite::MaybeTlsStream<tokio::net::TcpStream>>;

async fn connect_and_identify(settings: &ObsSettings) -> Result<WsStream, String> {
    let url = format!("ws://{}:{}", settings.host.trim(), settings.port);
    let (mut ws, _) = timeout(Duration::from_secs(4), connect_async(&url))
        .await
        .map_err(|_| format!("Timeout menghubungkan ke OBS ({url})"))?
        .map_err(|e| format!("Gagal terhubung ke OBS ({url}): {e}"))?;

    // Expect Op 0 Hello
    let hello_msg = timeout(Duration::from_secs(4), ws.next())
        .await
        .map_err(|_| "Timeout menunggu OBS Hello".to_string())?
        .ok_or("Koneksi OBS ditutup sebelum Hello")?
        .map_err(|e| format!("OBS WS read error: {e}"))?;

    let hello_val: Value = match hello_msg {
        Message::Text(t) => serde_json::from_str(&t).map_err(|e| e.to_string())?,
        _ => return Err("Respon OBS Hello tidak valid".into()),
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
        .map_err(|e| format!("Gagal mengirim OBS Identify: {e}"))?;

    // Expect Op 2 Identified
    let id_msg = timeout(Duration::from_secs(4), ws.next())
        .await
        .map_err(|_| "Timeout autentikasi OBS".to_string())?
        .ok_or("Autentikasi OBS ditolak (cek password WebSocket)")?
        .map_err(|e| format!("OBS auth error: {e}"))?;

    let id_val: Value = match id_msg {
        Message::Text(t) => serde_json::from_str(&t).map_err(|e| e.to_string())?,
        Message::Close(_) => return Err("Autentikasi OBS gagal — password salah?".into()),
        _ => return Err("Respon OBS Identify tidak valid".into()),
    };

    if id_val["op"].as_u64() != Some(2) {
        return Err("OBS gagal teridentifikasi".into());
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
        .map_err(|e| format!("Gagal mengirim request OBS: {e}"))?;

    loop {
        let msg = timeout(Duration::from_secs(4), ws.next())
            .await
            .map_err(|_| format!("Timeout menunggu respon OBS ({request_type})"))?
            .ok_or("Koneksi OBS terputus")?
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
                        .unwrap_or("Permintaan OBS ditolak");
                    return Err(format!("OBS error: {comment}"));
                }
            }
        }
    }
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
    let scenes = data["scenes"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|s| s["sceneName"].as_str().map(|n| n.to_string()))
                .collect()
        })
        .unwrap_or_default();
    Ok(scenes)
}

pub async fn execute_obs_command(
    settings: &ObsSettings,
    command: &ObsCommand,
) -> Result<String, String> {
    let mut ws = connect_and_identify(settings).await?;
    let res = match command {
        ObsCommand::SwitchScene { scene_name } => {
            send_obs_request(
                &mut ws,
                "SetCurrentProgramScene",
                Some(json!({ "sceneName": scene_name })),
            )
            .await?;
            format!("OBS Scene → {scene_name}")
        }
        ObsCommand::ToggleRecord => {
            let data = send_obs_request(&mut ws, "ToggleRecord", None).await?;
            let active = data["outputActive"].as_bool().unwrap_or(false);
            if active {
                "OBS Recording: MULAI".into()
            } else {
                "OBS Recording: BERHENTI".into()
            }
        }
        ObsCommand::ToggleStream => {
            let data = send_obs_request(&mut ws, "ToggleStream", None).await?;
            let active = data["outputActive"].as_bool().unwrap_or(false);
            if active {
                "OBS Stream: LIVE".into()
            } else {
                "OBS Stream: OFFLINE".into()
            }
        }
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
        ObsCommand::ToggleSceneItem {
            scene_name,
            item_name,
        } => {
            let id_data = send_obs_request(
                &mut ws,
                "GetSceneItemId",
                Some(json!({ "sceneName": scene_name, "sourceName": item_name })),
            )
            .await?;
            let item_id = id_data["sceneItemId"]
                .as_i64()
                .ok_or("Source tidak ditemukan di scene OBS")?;
            let enabled_data = send_obs_request(
                &mut ws,
                "GetSceneItemEnabled",
                Some(json!({ "sceneName": scene_name, "sceneItemId": item_id })),
            )
            .await?;
            let current = enabled_data["sceneItemEnabled"].as_bool().unwrap_or(true);
            send_obs_request(
                &mut ws,
                "SetSceneItemEnabled",
                Some(json!({
                    "sceneName": scene_name,
                    "sceneItemId": item_id,
                    "sceneItemEnabled": !current
                })),
            )
            .await?;
            format!(
                "OBS '{item_name}': {}",
                if !current { "TAMPIL" } else { "TERSEMBUNYI" }
            )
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
}

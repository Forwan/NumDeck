use crate::actions::audio::{self, AudioAppSession, AudioStatus};
use crate::actions::input::{self, set_physical_numlock};
use crate::actions::media_session;
use crate::actions::obs;
use crate::actions::soundboard::{self, AudioOutputDeviceInfo, SoundboardHandle};
use crate::actions::voice_bridge::{
    self, VbCableInstallResult, VoiceBridgeController, VoiceBridgeStatus,
};
use crate::actions::{emit_state_update, execute_action};
use crate::companion::{self, MobileRuntimeStatus, MobileServerController};
use crate::config;
use crate::config::schema::*;
use crate::hook::foreground;
use crate::hook::raw_input::{self, ConnectedKeyboard};
use crate::hud::HudController;
use crate::state::{AppState, FrontendStateSnapshot};
use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use std::fs;
use std::path::Path;
use std::sync::atomic::Ordering;
use std::sync::Arc;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_autostart::ManagerExt;

#[tauri::command]
pub fn get_state(state: State<'_, Arc<AppState>>) -> FrontendStateSnapshot {
    state.obs_refresh_notify.notify_one();
    state.build_snapshot()
}

fn apply_saved_config(
    app: &AppHandle,
    state: &Arc<AppState>,
    hud: &Arc<HudController>,
    mut new_config: AppConfig,
) -> Result<FrontendStateSnapshot, String> {
    config::ensure_valid_config(&mut new_config);
    config::save_config(&new_config)?;

    // Sync Windows autostart registry setting
    let autostart_mgr = app.autolaunch();
    if new_config.settings.autostart {
        let _ = autostart_mgr.enable();
    } else {
        let _ = autostart_mgr.disable();
    }

    {
        let mut cfg = state.config.write().map_err(|e| e.to_string())?;
        *cfg = new_config;
    }

    // Ensure active profile & page stay valid
    {
        let cfg = state.config.read().map_err(|e| e.to_string())?;
        let mut rt = state.runtime.write().map_err(|e| e.to_string())?;
        if !cfg.profiles.iter().any(|p| p.id == rt.active_profile_id) {
            rt.active_profile_id = cfg.default_profile_id.clone();
            rt.active_page_index = 0;
            rt.folder_stack.clear();
        } else if let Some(prof) = cfg.profiles.iter().find(|p| p.id == rt.active_profile_id) {
            rt.active_page_index = rt
                .active_page_index
                .min(prof.pages.len().saturating_sub(1));
            rt.folder_stack.retain(|fid| prof.folders.contains_key(fid));
        }
    }

    state.sync_atomics_from_config();
    state.obs_refresh_notify.notify_one();
    if let (Some(mobile), Some(sb)) = (
        app.try_state::<Arc<MobileServerController>>(),
        app.try_state::<SoundboardHandle>(),
    ) {
        mobile.sync_from_config(app, state, sb.inner(), hud);
    }
    if let Some(vb) = app.try_state::<Arc<VoiceBridgeController>>() {
        let vb_c = Arc::clone(vb.inner());
        let sb_cfg = state
            .config
            .read()
            .map(|c| c.settings.soundboard.clone())
            .unwrap_or_default();
        tauri::async_runtime::spawn(async move {
            let _ = tokio::task::spawn_blocking(move || vb_c.sync_from_settings(&sb_cfg)).await;
        });
    }
    hud.sync_visibility(app, state);
    emit_state_update(app, state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn save_config(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    new_config: AppConfig,
) -> Result<FrontendStateSnapshot, String> {
    apply_saved_config(&app, state.inner(), hud.inner(), new_config)
}

pub fn apply_deck_active_state(
    app: &AppHandle,
    state: &Arc<AppState>,
    hud: &Arc<HudController>,
    active: bool,
) {
    let mode = ToggleMode::from_u8(state.toggle_mode.load(Ordering::Relaxed));
    let kb_mode = KeyboardInputMode::from_u8(state.keyboard_mode.load(Ordering::Relaxed));
    let ignore_nl_dedicated = kb_mode == KeyboardInputMode::SpecificDevice
        && state.dedicated_ignore_numlock.load(Ordering::Relaxed);
    let kb_paused_by_mobile = state.mobile_keyboard_paused.load(Ordering::Relaxed);
    state.pressed_mask.store(0, Ordering::Relaxed);

    if ignore_nl_dedicated || matches!(mode, ToggleMode::CustomHotkey | ToggleMode::AlwaysOn) {
        // Software-only Deck pause/resume without flipping physical NumLock on the main keyboard
        state.manual_deck_override.store(!active, Ordering::Relaxed);
        state.deck_active.store(active, Ordering::Relaxed);
    } else if kb_paused_by_mobile {
        // Mobile-Only mode: toggle master Deck ON/OFF without disturbing physical PC NumLock LED
        let nl = state.numlock_on.load(Ordering::Relaxed);
        let expected_from_nl = match mode {
            ToggleMode::NumLockOff => !nl,
            ToggleMode::NumLockOn => nl,
            ToggleMode::CustomHotkey | ToggleMode::AlwaysOn => true,
        };
        state.deck_active.store(active, Ordering::Relaxed);
        state
            .manual_deck_override
            .store(active != expected_from_nl, Ordering::Relaxed);
    } else {
        let desired_nl = match mode {
            ToggleMode::NumLockOff => !active,
            ToggleMode::NumLockOn => active,
            ToggleMode::CustomHotkey | ToggleMode::AlwaysOn => false,
        };
        let actual_nl = set_physical_numlock(desired_nl);
        state.numlock_on.store(actual_nl, Ordering::Relaxed);
        state.deck_active.store(active, Ordering::Relaxed);
        // If UIPI prevented SendInput from flipping hardware NumLock, keep manual override
        // so Deck stays strictly ON/OFF as requested until physical NumLock is pressed.
        state
            .manual_deck_override
            .store(actual_nl != desired_nl, Ordering::Relaxed);
    }
    emit_state_update(app, state);
    if active {
        hud.trigger_auto_peek(app, state);
    } else {
        hud.sync_visibility(app, state);
    }
}

#[tauri::command]
pub async fn set_deck_active(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    active: bool,
) -> Result<FrontendStateSnapshot, String> {
    apply_deck_active_state(&app, state.inner(), hud.inner(), active);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub fn set_recording_hotkey(state: State<'_, Arc<AppState>>, recording: bool) {
    state.recording_hotkey.store(recording, Ordering::Relaxed);
}

#[tauri::command]
pub fn list_connected_keyboards() -> Vec<ConnectedKeyboard> {
    raw_input::list_connected_keyboards()
}

#[tauri::command]
pub fn set_detecting_keyboard(state: State<'_, Arc<AppState>>, detecting: bool) {
    state.detecting_keyboard.store(detecting, Ordering::Relaxed);
    if detecting {
        state.recording_trigger.store(false, Ordering::Relaxed);
    }
}

#[tauri::command]
pub fn set_recording_trigger(state: State<'_, Arc<AppState>>, recording: bool) {
    state.recording_trigger.store(recording, Ordering::Relaxed);
    if recording {
        state.detecting_keyboard.store(false, Ordering::Relaxed);
    }
}

fn apply_switch_profile(
    app: &AppHandle,
    state: &Arc<AppState>,
    hud: &Arc<HudController>,
    profile_id: String,
    pin_manual: bool,
) -> Result<FrontendStateSnapshot, String> {
    {
        let cfg = state.config.read().map_err(|e| e.to_string())?;
        if !cfg.profiles.iter().any(|p| p.id == profile_id) {
            return Err("Profil tidak ditemukan".into());
        }
        let mut rt = state.runtime.write().map_err(|e| e.to_string())?;
        rt.active_profile_id = profile_id;
        rt.active_page_index = 0;
        rt.folder_stack.clear();
        rt.manual_profile_override = pin_manual;
    }
    state.refresh_bound_mask();
    emit_state_update(app, state);
    hud.trigger_auto_peek(app, state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn switch_profile(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    profile_id: String,
    pin_manual: bool,
) -> Result<FrontendStateSnapshot, String> {
    apply_switch_profile(&app, state.inner(), hud.inner(), profile_id, pin_manual)
}

#[tauri::command]
pub fn set_manual_profile_override(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    manual: bool,
) -> FrontendStateSnapshot {
    if let Ok(mut rt) = state.runtime.write() {
        rt.manual_profile_override = manual;
    }
    emit_state_update(&app, &state);
    state.build_snapshot()
}

#[tauri::command]
pub async fn switch_page(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    page_index: usize,
) -> Result<FrontendStateSnapshot, String> {
    {
        let cfg = state.config.read().map_err(|e| e.to_string())?;
        let mut rt = state.runtime.write().map_err(|e| e.to_string())?;
        if let Some(prof) = cfg.profiles.iter().find(|p| p.id == rt.active_profile_id) {
            rt.active_page_index = page_index.min(prof.pages.len().saturating_sub(1));
            rt.folder_stack.clear();
        }
    }
    state.refresh_bound_mask();
    emit_state_update(&app, &state);
    hud.trigger_auto_peek(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn enter_folder(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    folder_id: String,
) -> Result<FrontendStateSnapshot, String> {
    {
        let cfg = state.config.read().map_err(|e| e.to_string())?;
        let mut rt = state.runtime.write().map_err(|e| e.to_string())?;
        let valid = cfg
            .profiles
            .iter()
            .find(|p| p.id == rt.active_profile_id)
            .map(|p| p.folders.contains_key(&folder_id))
            .unwrap_or(false);
        if !valid {
            return Err("Folder tidak ditemukan".into());
        }
        rt.folder_stack.push(folder_id);
    }
    state.refresh_bound_mask();
    emit_state_update(&app, &state);
    hud.trigger_auto_peek(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn exit_folder(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    to_root: bool,
) -> Result<FrontendStateSnapshot, String> {
    if let Ok(mut rt) = state.runtime.write() {
        if to_root {
            rt.folder_stack.clear();
        } else {
            rt.folder_stack.pop();
        }
    }
    state.refresh_bound_mask();
    emit_state_update(&app, &state);
    hud.trigger_auto_peek(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn test_action(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    soundboard: State<'_, SoundboardHandle>,
    hud: State<'_, Arc<HudController>>,
    action: Action,
) -> Result<(), String> {
    execute_action(
        app,
        state.inner().clone(),
        soundboard.inner().clone(),
        hud.inner().clone(),
        action,
    )
    .await
}

#[tauri::command]
pub async fn trigger_key(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    soundboard: State<'_, SoundboardHandle>,
    hud: State<'_, Arc<HudController>>,
    key: NumpadKey,
) -> Result<(), String> {
    use tauri::Emitter;
    // Enforce master Deck ON/OFF for Overlay HUD clicks too!
    if !state.should_execute_interactive_key(key) {
        return Ok(());
    }

    let _ = app.emit(
        "numdeck://key-state",
        crate::actions::KeyStateEvent { key, pressed: true },
    );

    let app_up = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(140)).await;
        let _ = app_up.emit(
            "numdeck://key-state",
            crate::actions::KeyStateEvent {
                key,
                pressed: false,
            },
        );
    });

    if let Some(binding) = state.resolve_key_binding(key) {
        if !matches!(binding.action, Action::None) {
            execute_action(
                app,
                state.inner().clone(),
                soundboard.inner().clone(),
                hud.inner().clone(),
                binding.action,
            )
            .await?;
        }
    }
    Ok(())
}

#[tauri::command]
pub async fn media_transport(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    command: MediaCommand,
) -> Result<(), String> {
    media_session::mark_media_transport_activity();
    tokio::task::spawn_blocking(move || {
        if !media_session::try_send_smtc_command(command) {
            input::send_media_command(command);
        }
    })
    .await
    .map_err(|e| e.to_string())?;

    // Non-blocking follow-up refreshes so rapid Previous/Next skips stay instant & never
    // overwrite an active Now Playing bar with None while the player reloads metadata.
    let app_c = app.clone();
    let state_c = Arc::clone(state.inner());
    tauri::async_runtime::spawn(async move {
        for delay_ms in [160u64, 650u64] {
            tokio::time::sleep(std::time::Duration::from_millis(delay_ms)).await;
            if let Ok(Some(next_np)) =
                tokio::task::spawn_blocking(media_session::query_now_playing).await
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
    Ok(())
}

#[tauri::command]
pub async fn get_audio_status(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<AudioStatus, String> {
    let (status, sessions) = tokio::task::spawn_blocking(audio::query_full_audio_snapshot)
        .await
        .map_err(|e| e.to_string())?;
    if let Ok(mut rt) = state.runtime.write() {
        rt.mic_muted = status.mic_muted;
        rt.speaker_muted = status.speaker_muted;
        rt.speaker_volume = status.speaker_volume;
        if let Some(ref sel) = rt.selected_audio_app {
            if !sessions.iter().any(|s| s.app_id.eq_ignore_ascii_case(sel)) {
                rt.selected_audio_app = None;
            }
        }
        rt.audio_sessions = sessions;
    }
    emit_state_update(&app, &state);
    Ok(status)
}

#[tauri::command]
pub async fn list_audio_sessions(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<Vec<AudioAppSession>, String> {
    let (status, sessions) = tokio::task::spawn_blocking(audio::query_full_audio_snapshot)
        .await
        .map_err(|e| e.to_string())?;
    if let Ok(mut rt) = state.runtime.write() {
        rt.mic_muted = status.mic_muted;
        rt.speaker_muted = status.speaker_muted;
        rt.speaker_volume = status.speaker_volume;
        if let Some(ref sel) = rt.selected_audio_app {
            if !sessions.iter().any(|s| s.app_id.eq_ignore_ascii_case(sel)) {
                rt.selected_audio_app = None;
            }
        }
        rt.audio_sessions = sessions.clone();
    }
    emit_state_update(&app, &state);
    Ok(sessions)
}

#[tauri::command]
pub async fn set_selected_audio_app(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    app_id: Option<String>,
) -> Result<FrontendStateSnapshot, String> {
    let normalized = app_id
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty());
    let (status, sessions) = tokio::task::spawn_blocking(audio::query_full_audio_snapshot)
        .await
        .map_err(|e| e.to_string())?;
    if let Ok(mut rt) = state.runtime.write() {
        rt.mic_muted = status.mic_muted;
        rt.speaker_muted = status.speaker_muted;
        rt.speaker_volume = status.speaker_volume;
        rt.selected_audio_app = normalized.filter(|sel| {
            sessions.iter().any(|s| s.app_id.eq_ignore_ascii_case(sel))
        });
        rt.audio_sessions = sessions;
    }
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn set_app_audio_volume(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    app_id: String,
    volume: u8,
) -> Result<FrontendStateSnapshot, String> {
    let (status, sessions) =
        tokio::task::spawn_blocking(move || audio::set_app_volume(&app_id, volume))
            .await
            .map_err(|e| e.to_string())??;
    if let Ok(mut rt) = state.runtime.write() {
        rt.mic_muted = status.mic_muted;
        rt.speaker_muted = status.speaker_muted;
        rt.speaker_volume = status.speaker_volume;
        rt.audio_sessions = sessions;
    }
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn toggle_app_audio_mute(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    app_id: String,
) -> Result<FrontendStateSnapshot, String> {
    let (status, sessions) =
        tokio::task::spawn_blocking(move || audio::toggle_app_mute(&app_id))
            .await
            .map_err(|e| e.to_string())??;
    if let Ok(mut rt) = state.runtime.write() {
        rt.mic_muted = status.mic_muted;
        rt.speaker_muted = status.speaker_muted;
        rt.speaker_volume = status.speaker_volume;
        rt.audio_sessions = sessions;
    }
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn list_soundboard_devices() -> Vec<AudioOutputDeviceInfo> {
    tokio::task::spawn_blocking(soundboard::list_audio_output_devices)
        .await
        .unwrap_or_default()
}

#[tauri::command]
pub async fn test_soundboard_routing(
    state: State<'_, Arc<AppState>>,
    soundboard: State<'_, SoundboardHandle>,
) -> Result<String, String> {
    let sb_settings = state
        .config
        .read()
        .map(|c| c.settings.soundboard.clone())
        .unwrap_or_default();
    let sb = soundboard.inner().clone();
    tokio::task::spawn_blocking(move || sb.play_test_chime(&sb_settings))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn stop_all_sounds(soundboard: State<'_, SoundboardHandle>) -> Result<(), String> {
    soundboard.stop_all();
    Ok(())
}

#[tauri::command]
pub async fn get_voice_bridge_status(
    bridge: State<'_, Arc<VoiceBridgeController>>,
) -> Result<VoiceBridgeStatus, String> {
    let vb = Arc::clone(bridge.inner());
    tokio::task::spawn_blocking(move || vb.status())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_voice_bridge_level(bridge: State<'_, Arc<VoiceBridgeController>>) -> f32 {
    bridge.current_mic_level()
}

#[tauri::command]
pub async fn set_voice_bridge_enabled(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    bridge: State<'_, Arc<VoiceBridgeController>>,
    enabled: bool,
) -> Result<VoiceBridgeStatus, String> {
    // When turning ON, auto-select the detected Virtual Cable as Primary Soundboard Output
    // if the user hasn't picked one yet so Soundboard SFX immediately route into Discord/Games!
    let sb_cfg = {
        let mut cfg = state.config.write().map_err(|e| e.to_string())?;
        cfg.settings.soundboard.voice_bridge_enabled = enabled;
        if enabled {
            let current_is_good_virtual = cfg
                .settings
                .soundboard
                .output_device
                .as_deref()
                .map(|n| soundboard::virtual_cable_priority(n) >= 2)
                .unwrap_or(false);
            if !current_is_good_virtual {
                let outputs = soundboard::list_audio_output_devices();
                if let Some(vdev) = soundboard::pick_best_virtual_output(&outputs) {
                    cfg.settings.soundboard.output_device = Some(vdev.name.clone());
                }
            }
        }
        let _ = config::save_config(&cfg);
        cfg.settings.soundboard.clone()
    };

    let vb = Arc::clone(bridge.inner());
    let status = tokio::task::spawn_blocking(move || vb.sync_from_settings(&sb_cfg))
        .await
        .map_err(|e| e.to_string())?;

    // If starting failed (e.g. no driver or no mic), reflect enabled=false cleanly in config
    if enabled && !status.active {
        if let Ok(mut cfg) = state.config.write() {
            cfg.settings.soundboard.voice_bridge_enabled = false;
            let _ = config::save_config(&cfg);
        }
    }

    emit_state_update(&app, state.inner());
    Ok(status)
}

#[tauri::command]
pub async fn install_vb_cable(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<VbCableInstallResult, String> {
    let result = voice_bridge::install_vb_cable_driver().await?;
    if result.virtual_cable_detected {
        if let Some(ref render_name) = result.detected_render_name {
            if let Ok(mut cfg) = state.config.write() {
                cfg.settings.soundboard.output_device = Some(render_name.clone());
                let _ = config::save_config(&cfg);
            }
            emit_state_update(&app, state.inner());
        }
    }
    Ok(result)
}

#[tauri::command]
pub async fn restore_original_mic(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    bridge: State<'_, Arc<VoiceBridgeController>>,
) -> Result<String, String> {
    if let Ok(mut cfg) = state.config.write() {
        cfg.settings.soundboard.voice_bridge_enabled = false;
        let _ = config::save_config(&cfg);
    }
    let vb = Arc::clone(bridge.inner());
    let restored = tokio::task::spawn_blocking(move || {
        vb.shutdown_and_restore();
        vb.manual_restore_mic()
    })
    .await
    .map_err(|e| e.to_string())??;
    emit_state_update(&app, state.inner());
    Ok(restored)
}

#[tauri::command]
pub async fn get_mobile_status(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    mobile: State<'_, Arc<MobileServerController>>,
) -> Result<MobileRuntimeStatus, String> {
    let port = state
        .config
        .read()
        .map(|c| c.settings.mobile.port)
        .unwrap_or_else(|_| default_mobile_port());
    let last_err = state
        .runtime
        .read()
        .ok()
        .and_then(|rt| rt.mobile_status.last_error.clone());
    mobile.update_runtime_status(&state, port, last_err);
    emit_state_update(&app, &state);
    let status = state
        .runtime
        .read()
        .map(|rt| rt.mobile_status.clone())
        .unwrap_or_default();
    Ok(status)
}

#[tauri::command]
pub async fn regenerate_mobile_token(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
) -> Result<FrontendStateSnapshot, String> {
    let mut next_cfg = state.config.read().map_err(|e| e.to_string())?.clone();
    next_cfg.settings.mobile.token = generate_mobile_token();
    apply_saved_config(&app, state.inner(), hud.inner(), next_cfg)
}

#[tauri::command]
pub async fn open_mobile_firewall(state: State<'_, Arc<AppState>>) -> Result<u16, String> {
    let port = state
        .config
        .read()
        .map(|c| c.settings.mobile.port)
        .unwrap_or_else(|_| default_mobile_port());
    tokio::task::spawn_blocking(move || companion::open_windows_firewall_port(port))
        .await
        .map_err(|e| e.to_string())??;
    Ok(port)
}

#[tauri::command]
pub fn list_running_apps() -> Vec<String> {
    foreground::list_running_apps()
}

#[tauri::command]
pub fn import_custom_icon(source_path: String) -> Result<String, String> {
    let src = Path::new(&source_path);
    if !src.exists() {
        return Err("File gambar tidak ditemukan".into());
    }
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png")
        .to_ascii_lowercase();
    if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp" | "svg" | "gif") {
        return Err("Format gambar tidak didukung (gunakan PNG/JPG/SVG/WEBP/GIF)".into());
    }
    let icons_dir = config::icons_dir();
    fs::create_dir_all(&icons_dir).map_err(|e| e.to_string())?;
    let file_name = format!("{}.{}", uuid::Uuid::new_v4(), ext);
    let dest = icons_dir.join(&file_name);
    fs::copy(src, &dest).map_err(|e| format!("Gagal menyalin ikon: {e}"))?;
    Ok(file_name)
}

#[tauri::command]
pub async fn extract_app_icon(app_path: String) -> Result<String, String> {
    tokio::task::spawn_blocking(move || crate::actions::icon_extract::extract_app_icon(&app_path))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn read_icon_data_url(file_name: String) -> Result<String, String> {
    // Prevent path traversal
    if file_name.contains('/') || file_name.contains('\\') || file_name.contains("..") {
        return Err("Nama file ikon tidak valid".into());
    }
    let path = config::icons_dir().join(&file_name);
    let bytes = fs::read(&path).map_err(|e| format!("Ikon tidak ditemukan: {e}"))?;
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("png")
        .to_ascii_lowercase();
    let mime = match ext.as_str() {
        "svg" => "image/svg+xml",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        _ => "image/png",
    };
    Ok(format!("data:{mime};base64,{}", BASE64.encode(bytes)))
}

#[tauri::command]
pub fn export_config_file(
    state: State<'_, Arc<AppState>>,
    dest_path: String,
) -> Result<(), String> {
    let cfg = state.config.read().map_err(|e| e.to_string())?.clone();
    config::save_config_to(&cfg, Path::new(&dest_path))
}

#[tauri::command]
pub async fn import_config_file(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    src_path: String,
) -> Result<FrontendStateSnapshot, String> {
    let loaded = config::load_config_from(Path::new(&src_path))?;
    apply_saved_config(&app, state.inner(), hud.inner(), loaded)
}

#[tauri::command]
pub fn export_profile_template(
    state: State<'_, Arc<AppState>>,
    profile_id: String,
    dest_path: String,
) -> Result<(), String> {
    let profile = {
        let cfg = state.config.read().map_err(|e| e.to_string())?;
        cfg.profiles
            .iter()
            .find(|p| p.id == profile_id)
            .cloned()
            .ok_or_else(|| "Profil tidak ditemukan".to_string())?
    };
    config::export_profile_template(&profile, Path::new(&dest_path))
}

#[tauri::command]
pub async fn import_profile_template(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    src_path: String,
) -> Result<FrontendStateSnapshot, String> {
    let imported = config::import_profile_templates_from(Path::new(&src_path))?;
    let first_new_id = imported[0].id.clone();

    let mut next_cfg = state.config.read().map_err(|e| e.to_string())?.clone();
    for mut prof in imported {
        // Avoid duplicate profile name collision by suffixing if needed
        let base_name = prof.name.clone();
        if next_cfg.profiles.iter().any(|p| p.name.eq_ignore_ascii_case(&base_name)) {
            prof.name = format!("{base_name} (Template)");
        }
        next_cfg.profiles.push(prof);
    }

    let _ = apply_saved_config(&app, state.inner(), hud.inner(), next_cfg)?;
    apply_switch_profile(&app, state.inner(), hud.inner(), first_new_id, true)
}

#[tauri::command]
pub async fn reset_settings_only(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
) -> Result<FrontendStateSnapshot, String> {
    let mut next_cfg = state.config.read().map_err(|e| e.to_string())?.clone();
    next_cfg.settings = AppSettings::default();
    apply_saved_config(&app, state.inner(), hud.inner(), next_cfg)
}

#[tauri::command]
pub async fn reset_all_config(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
) -> Result<FrontendStateSnapshot, String> {
    let starter = config::default_starter_config();
    if let Ok(mut rt) = state.runtime.write() {
        rt.active_profile_id = starter.default_profile_id.clone();
        rt.active_page_index = 0;
        rt.folder_stack.clear();
        rt.manual_profile_override = false;
    }
    state.manual_deck_override.store(false, Ordering::Relaxed);
    apply_saved_config(&app, state.inner(), hud.inner(), starter)
}

#[tauri::command]
pub async fn test_obs_connection(settings: ObsSettings) -> Result<String, String> {
    obs::test_connection(&settings).await
}

#[tauri::command]
pub async fn get_obs_scenes(settings: ObsSettings) -> Result<Vec<String>, String> {
    obs::fetch_scenes(&settings).await
}

#[tauri::command]
pub async fn get_obs_metadata(settings: ObsSettings) -> Result<obs::ObsMetadata, String> {
    obs::fetch_obs_metadata(&settings).await
}

#[tauri::command]
pub async fn get_obs_scene_items(
    settings: ObsSettings,
    scene_name: String,
) -> Result<Vec<obs::ObsSceneItemInfo>, String> {
    obs::fetch_scene_items(&settings, &scene_name).await
}

#[tauri::command]
pub async fn get_obs_source_filters(
    settings: ObsSettings,
    source_name: String,
) -> Result<Vec<obs::ObsFilterInfo>, String> {
    obs::fetch_source_filters(&settings, &source_name).await
}

#[tauri::command]
pub async fn refresh_obs_status(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
) -> Result<obs::ObsLiveStatus, String> {
    let (obs_settings, targets) = {
        let cfg = state.config.read().map_err(|e| e.to_string())?;
        (
            cfg.settings.obs.clone(),
            obs::collect_obs_watch_targets(&cfg),
        )
    };
    let live = obs::fetch_obs_live_status(&obs_settings, &targets).await;
    if let Ok(mut rt) = state.runtime.write() {
        rt.obs_status = live.clone();
    }
    let snapshot = state.build_snapshot();
    let _ = tauri::Emitter::emit(&app, "numdeck://state-updated", snapshot);
    Ok(live)
}

#[tauri::command]
pub async fn set_hud_mode(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    mode: HudMode,
) -> Result<FrontendStateSnapshot, String> {
    {
        let mut cfg = state.config.write().map_err(|e| e.to_string())?;
        cfg.settings.hud.mode = mode;
        config::save_config(&cfg)?;
    }
    hud.sync_visibility(&app, &state);
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn hide_hud(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
) -> Result<FrontendStateSnapshot, String> {
    hud.hide_now(&app, &state);
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn show_hud(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    minimized: Option<bool>,
) -> Result<FrontendStateSnapshot, String> {
    hud.show_pinned(&app, &state, minimized);
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn set_hud_minimized(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    minimized: bool,
) -> Result<FrontendStateSnapshot, String> {
    hud.set_minimized(&app, &state, minimized);
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub fn preview_hud_scale(app: AppHandle, hud: State<'_, Arc<HudController>>, scale: f32) {
    hud.preview_scale(&app, scale);
}

#[tauri::command]
pub async fn set_hud_scale(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    scale: f32,
) -> Result<FrontendStateSnapshot, String> {
    hud.set_scale(&app, &state, scale);
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub fn preview_hud_bounds(
    app: AppHandle,
    hud: State<'_, Arc<HudController>>,
    x: Option<i32>,
    y: Option<i32>,
    width: f64,
    height: f64,
) {
    hud.preview_bounds(&app, x, y, width, height);
}

#[tauri::command]
pub async fn set_hud_bounds(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    x: Option<i32>,
    y: Option<i32>,
    width: f64,
    height: f64,
) -> Result<FrontendStateSnapshot, String> {
    hud.set_bounds(&app, &state, x, y, width, height);
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn set_hud_opacity(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    opacity: f32,
) -> Result<FrontendStateSnapshot, String> {
    let clamped = if opacity.is_finite() {
        (opacity.clamp(0.10, 1.0) * 100.0).round() / 100.0
    } else {
        0.92
    };
    {
        let mut cfg = state.config.write().map_err(|e| e.to_string())?;
        cfg.settings.hud.opacity = clamped;
        config::save_config(&cfg)?;
    }
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn set_hud_always_on_top(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    always_on_top: bool,
) -> Result<FrontendStateSnapshot, String> {
    hud.set_always_on_top(&app, &state, always_on_top);
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn set_hud_click_through(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
    click_through: bool,
) -> Result<FrontendStateSnapshot, String> {
    hud.set_click_through(&app, &state, click_through);
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub fn preview_hud_position(app: AppHandle, hud: State<'_, Arc<HudController>>, x: i32, y: i32) {
    hud.preview_position(&app, x, y);
}

#[tauri::command]
pub fn save_hud_position(
    state: State<'_, Arc<AppState>>,
    x: i32,
    y: i32,
) -> Result<(), String> {
    let mut cfg = state.config.write().map_err(|e| e.to_string())?;
    cfg.settings.hud.x = Some(x);
    cfg.settings.hud.y = Some(y);
    config::save_config(&cfg)
}

#[tauri::command]
pub async fn reset_hud_position(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
) -> Result<FrontendStateSnapshot, String> {
    hud.reset_position(&app, &state);
    emit_state_update(&app, &state);
    Ok(state.build_snapshot())
}

#[tauri::command]
pub async fn trigger_hud_peek(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    hud: State<'_, Arc<HudController>>,
) -> Result<(), String> {
    hud.trigger_auto_peek(&app, &state);
    Ok(())
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

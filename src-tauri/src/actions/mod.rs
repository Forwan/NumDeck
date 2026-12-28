pub mod audio;
pub mod icon_extract;
pub mod input;
pub mod launcher;
pub mod media_session;
pub mod obs;
pub mod soundboard;
pub mod voice_bridge;

use crate::companion::MobileServerController;
use crate::config::schema::*;
use crate::hook::HookEvent;
use crate::hud::HudController;
use crate::state::AppState;
use crate::tray;
use serde::Serialize;
use soundboard::SoundboardHandle;
use std::collections::HashMap;
use std::future::Future;
use std::pin::Pin;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::mpsc::UnboundedReceiver;

#[derive(Debug, Clone, Serialize)]
pub struct KeyStateEvent {
    pub key: NumpadKey,
    pub pressed: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct ToastEvent {
    pub kind: String,
    pub message: String,
}

pub fn emit_state_update(app: &AppHandle, state: &AppState) {
    let snapshot = state.build_snapshot();
    if let Some(mobile) = app.try_state::<Arc<MobileServerController>>() {
        mobile.broadcast_state(&snapshot);
    }
    let _ = app.emit("numdeck://state-updated", snapshot);
    tray::refresh_tray_menu(app, state);
}

pub fn emit_toast(app: &AppHandle, kind: &str, message: impl Into<String>) {
    let ev = ToastEvent {
        kind: kind.to_string(),
        message: message.into(),
    };
    if let Some(mobile) = app.try_state::<Arc<MobileServerController>>() {
        mobile.broadcast_toast(&ev);
    }
    let _ = app.emit("numdeck://toast", ev);
}

pub fn spawn_event_loop(
    app: AppHandle,
    state: Arc<AppState>,
    soundboard: SoundboardHandle,
    hud: Arc<HudController>,
    mut rx: UnboundedReceiver<HookEvent>,
) {
    tauri::async_runtime::spawn(async move {
        let mut last_repeat: HashMap<NumpadKey, Instant> = HashMap::new();

        while let Some(event) = rx.recv().await {
            match event {
                HookEvent::DeckModeToggled { active, .. } => {
                    emit_state_update(&app, &state);
                    if active {
                        hud.trigger_auto_peek(&app, &state);
                    } else {
                        hud.sync_visibility(&app, &state);
                    }
                }
                HookEvent::ForegroundAppChanged(exe) => {
                    let profile_switched = state.handle_foreground_exe(exe);
                    if profile_switched {
                        emit_state_update(&app, &state);
                        hud.trigger_auto_peek(&app, &state);
                    }
                }
                HookEvent::KeyboardsChanged => {
                    let _ = app.emit("numdeck://keyboards-changed", ());
                }
                HookEvent::KeyboardDetected(ev) => {
                    let _ = app.emit("numdeck://keyboard-detected", ev);
                }
                HookEvent::TriggerRecorded(ev) => {
                    let _ = app.emit("numdeck://trigger-recorded", ev);
                }
                HookEvent::KeyUp(key) => {
                    last_repeat.remove(&key);
                    let ev = KeyStateEvent {
                        key,
                        pressed: false,
                    };
                    if let Some(mobile) = app.try_state::<Arc<MobileServerController>>() {
                        mobile.broadcast_key_state(&ev);
                    }
                    let _ = app.emit("numdeck://key-state", ev);
                }
                HookEvent::KeyDown(key) => {
                    last_repeat.insert(key, Instant::now());
                    let ev = KeyStateEvent { key, pressed: true };
                    if let Some(mobile) = app.try_state::<Arc<MobileServerController>>() {
                        mobile.broadcast_key_state(&ev);
                    }
                    let _ = app.emit("numdeck://key-state", ev);
                    if key == NumpadKey::NumLock && !state.is_numlock_slot_free() {
                        continue;
                    }
                    if let Some(binding) = state.resolve_key_binding(key) {
                        if !matches!(binding.action, Action::None) {
                            let app_c = app.clone();
                            let state_c = state.clone();
                            let sb_c = soundboard.clone();
                            let hud_c = hud.clone();
                            tauri::async_runtime::spawn(async move {
                                if let Err(err) =
                                    execute_action(app_c.clone(), state_c, sb_c, hud_c, binding.action)
                                        .await
                                {
                                    emit_toast(&app_c, "error", err);
                                }
                            });
                        }
                    }
                }
                HookEvent::KeyRepeat(key) => {
                    if let Some(binding) = state.resolve_key_binding(key) {
                        let is_obs_vol = matches!(
                            binding.action,
                            Action::ObsAction {
                                command: ObsCommand::AdjustInputVolume { .. }
                            }
                        );
                        let min_interval = if is_obs_vol {
                            Duration::from_millis(220)
                        } else {
                            Duration::from_millis(105)
                        };
                        let should_fire = match last_repeat.get(&key) {
                            Some(prev) => prev.elapsed() >= min_interval,
                            None => true,
                        };
                        if !should_fire {
                            continue;
                        }
                        let repeatable = binding.repeat_on_hold
                            || is_obs_vol
                            || matches!(
                                binding.action,
                                Action::AudioControl {
                                    command: AudioCommand::VolumeUp | AudioCommand::VolumeDown,
                                    ..
                                }
                            );
                        if repeatable && !matches!(binding.action, Action::None) {
                            last_repeat.insert(key, Instant::now());
                            let app_c = app.clone();
                            let state_c = state.clone();
                            let sb_c = soundboard.clone();
                            let hud_c = hud.clone();
                            tauri::async_runtime::spawn(async move {
                                let _ =
                                    execute_action(app_c, state_c, sb_c, hud_c, binding.action)
                                        .await;
                            });
                        }
                    }
                }
            }
        }
    });
}

pub fn execute_action(
    app: AppHandle,
    state: Arc<AppState>,
    soundboard: SoundboardHandle,
    hud: Arc<HudController>,
    action: Action,
) -> Pin<Box<dyn Future<Output = Result<(), String>> + Send>> {
    Box::pin(async move {
        match action {
            Action::None => Ok(()),
            Action::OpenApp {
                path,
                args,
                working_dir,
            } => tokio::task::spawn_blocking(move || {
                launcher::open_app(&path, &args, working_dir.as_deref())
            })
            .await
            .map_err(|e| e.to_string())?,

            Action::OpenUrl { url } => {
                tokio::task::spawn_blocking(move || launcher::open_url(&url))
                    .await
                    .map_err(|e| e.to_string())?
            }

            Action::OpenPath { path } => {
                tokio::task::spawn_blocking(move || launcher::open_path(&path))
                    .await
                    .map_err(|e| e.to_string())?
            }

            Action::Hotkey { keys } => {
                tokio::task::spawn_blocking(move || input::send_hotkey(&keys))
                    .await
                    .map_err(|e| e.to_string())?
            }

            Action::TextSnippet { text, mode } => {
                tokio::task::spawn_blocking(move || input::send_text_snippet(&text, mode))
                    .await
                    .map_err(|e| e.to_string())?
            }

            Action::MediaControl { command } => {
                media_session::mark_media_transport_activity();
                tokio::task::spawn_blocking(move || {
                    if !media_session::try_send_smtc_command(command) {
                        input::send_media_command(command);
                    }
                })
                .await
                .map_err(|e| e.to_string())?;
                Ok(())
            }

            Action::AudioControl {
                command,
                step,
                value,
                target,
            } => {
                match command {
                    AudioCommand::ToggleMicMute => {
                        let status = tokio::task::spawn_blocking(audio::toggle_mic_mute)
                            .await
                            .map_err(|e| e.to_string())??;
                        if let Ok(mut rt) = state.runtime.write() {
                            rt.mic_muted = status.mic_muted;
                            rt.speaker_muted = status.speaker_muted;
                            rt.speaker_volume = status.speaker_volume;
                        }
                        emit_state_update(&app, &state);
                        Ok(())
                    }
                    AudioCommand::CycleMixerTarget => {
                        let (status, sessions) =
                            tokio::task::spawn_blocking(audio::query_full_audio_snapshot)
                                .await
                                .map_err(|e| e.to_string())?;
                        if let Ok(mut rt) = state.runtime.write() {
                            rt.mic_muted = status.mic_muted;
                            rt.speaker_muted = status.speaker_muted;
                            rt.speaker_volume = status.speaker_volume;

                            // Cycle order: Master (None) -> App 1 -> App 2 -> ... -> Master
                            let mut cycle: Vec<Option<String>> = Vec::with_capacity(sessions.len() + 1);
                            cycle.push(None);
                            for s in &sessions {
                                cycle.push(Some(s.app_id.clone()));
                            }
                            let next_target = if cycle.len() <= 1 {
                                None
                            } else if let Some(pos) = cycle.iter().position(|c| match (c, &rt.selected_audio_app) {
                                (None, None) => true,
                                (Some(a), Some(b)) => a.eq_ignore_ascii_case(b),
                                _ => false,
                            }) {
                                cycle[(pos + 1) % cycle.len()].clone()
                            } else {
                                cycle[1].clone()
                            };
                            rt.selected_audio_app = next_target;
                            rt.audio_sessions = sessions;
                        }
                        emit_state_update(&app, &state);
                        hud.trigger_auto_peek(&app, &state);
                        Ok(())
                    }
                    AudioCommand::SelectMixerTarget => {
                        let (status, sessions, fg_exe) = tokio::task::spawn_blocking(|| {
                            let (st, sess) = audio::query_full_audio_snapshot();
                            let fg = audio::foreground_app_id();
                            (st, sess, fg)
                        })
                        .await
                        .map_err(|e| e.to_string())?;

                        let desired: Option<String> = match &target {
                            AudioTarget::Master | AudioTarget::MixerActive => None,
                            AudioTarget::ForegroundApp => {
                                let candidate = fg_exe
                                    .filter(|e| !e.eq_ignore_ascii_case("numdeck.exe"))
                                    .or_else(|| {
                                        state
                                            .runtime
                                            .read()
                                            .ok()
                                            .and_then(|rt| rt.active_foreground_exe.clone())
                                            .filter(|e| !e.eq_ignore_ascii_case("numdeck.exe"))
                                    });
                                match candidate {
                                    Some(id)
                                        if sessions
                                            .iter()
                                            .any(|s| s.app_id.eq_ignore_ascii_case(&id)) =>
                                    {
                                        Some(id)
                                    }
                                    Some(id) => {
                                        emit_toast(
                                            &app,
                                            "info",
                                            format!("'{id}' belum mengeluarkan suara — kembali ke Master"),
                                        );
                                        None
                                    }
                                    None => None,
                                }
                            }
                            AudioTarget::SpecificApp { app_id, .. } => {
                                let trimmed = app_id.trim().to_ascii_lowercase();
                                if trimmed.is_empty() {
                                    None
                                } else if sessions
                                    .iter()
                                    .any(|s| s.app_id.eq_ignore_ascii_case(&trimmed))
                                {
                                    Some(trimmed)
                                } else {
                                    return Err(format!(
                                        "Aplikasi '{trimmed}' tidak sedang memiliki sesi audio aktif"
                                    ));
                                }
                            }
                        };

                        if let Ok(mut rt) = state.runtime.write() {
                            rt.mic_muted = status.mic_muted;
                            rt.speaker_muted = status.speaker_muted;
                            rt.speaker_volume = status.speaker_volume;
                            rt.selected_audio_app = desired;
                            rt.audio_sessions = sessions;
                        }
                        emit_state_update(&app, &state);
                        hud.trigger_auto_peek(&app, &state);
                        Ok(())
                    }
                    AudioCommand::VolumeUp
                    | AudioCommand::VolumeDown
                    | AudioCommand::SetVolume
                    | AudioCommand::ToggleSpeakerMute => {
                        let is_mixer_active = matches!(target, AudioTarget::MixerActive);
                        let effective_app: Option<String> = match target {
                            AudioTarget::Master => None,
                            AudioTarget::MixerActive => state
                                .runtime
                                .read()
                                .ok()
                                .and_then(|rt| rt.selected_audio_app.clone()),
                            AudioTarget::ForegroundApp => {
                                let fg_now = tokio::task::spawn_blocking(audio::foreground_app_id)
                                    .await
                                    .map_err(|e| e.to_string())?;
                                let resolved = fg_now
                                    .filter(|e| !e.eq_ignore_ascii_case("numdeck.exe"))
                                    .or_else(|| {
                                        state
                                            .runtime
                                            .read()
                                            .ok()
                                            .and_then(|rt| rt.active_foreground_exe.clone())
                                            .filter(|e| !e.eq_ignore_ascii_case("numdeck.exe"))
                                    });
                                match resolved {
                                    Some(id) => Some(id),
                                    None => {
                                        return Err(
                                            "Tidak ada aplikasi aktif yang bisa diatur volumenya"
                                                .into(),
                                        );
                                    }
                                }
                            }
                            AudioTarget::SpecificApp { app_id, .. } => {
                                let trimmed = app_id.trim().to_ascii_lowercase();
                                if trimmed.is_empty() {
                                    None
                                } else {
                                    Some(trimmed)
                                }
                            }
                        };

                        let run_master = |cmd: AudioCommand, stp: Option<u8>, val: Option<u8>| match cmd {
                            AudioCommand::VolumeUp => {
                                audio::adjust_speaker_volume(stp.unwrap_or(4) as i32)
                            }
                            AudioCommand::VolumeDown => {
                                audio::adjust_speaker_volume(-(stp.unwrap_or(4) as i32))
                            }
                            AudioCommand::SetVolume => audio::set_speaker_volume(val.unwrap_or(50)),
                            AudioCommand::ToggleSpeakerMute => audio::toggle_speaker_mute(),
                            _ => Ok(audio::query_audio_status()),
                        };

                        if let Some(app_id) = effective_app {
                            let app_id_c = app_id.clone();
                            let app_res = tokio::task::spawn_blocking(move || match command {
                                AudioCommand::VolumeUp => {
                                    audio::adjust_app_volume(&app_id_c, step.unwrap_or(4) as i32)
                                }
                                AudioCommand::VolumeDown => {
                                    audio::adjust_app_volume(&app_id_c, -(step.unwrap_or(4) as i32))
                                }
                                AudioCommand::SetVolume => {
                                    audio::set_app_volume(&app_id_c, value.unwrap_or(50))
                                }
                                AudioCommand::ToggleSpeakerMute => audio::toggle_app_mute(&app_id_c),
                                _ => Ok(audio::query_full_audio_snapshot()),
                            })
                            .await
                            .map_err(|e| e.to_string())?;

                            match app_res {
                                Ok((status, sessions)) => {
                                    if let Ok(mut rt) = state.runtime.write() {
                                        rt.mic_muted = status.mic_muted;
                                        rt.speaker_muted = status.speaker_muted;
                                        rt.speaker_volume = status.speaker_volume;
                                        rt.audio_sessions = sessions;
                                    }
                                    emit_state_update(&app, &state);
                                    Ok(())
                                }
                                Err(err) if is_mixer_active => {
                                    // Selected app closed: smoothly fall back to Master output
                                    let (status, sessions) = tokio::task::spawn_blocking(move || {
                                        let st = run_master(command, step, value)?;
                                        let sess = audio::query_app_sessions();
                                        Ok::<_, String>((st, sess))
                                    })
                                    .await
                                    .map_err(|e| e.to_string())??;
                                    if let Ok(mut rt) = state.runtime.write() {
                                        rt.selected_audio_app = None;
                                        rt.mic_muted = status.mic_muted;
                                        rt.speaker_muted = status.speaker_muted;
                                        rt.speaker_volume = status.speaker_volume;
                                        rt.audio_sessions = sessions;
                                    }
                                    emit_state_update(&app, &state);
                                    let _ = err;
                                    Ok(())
                                }
                                Err(err) => Err(err),
                            }
                        } else {
                            let status = tokio::task::spawn_blocking(move || {
                                run_master(command, step, value)
                            })
                            .await
                            .map_err(|e| e.to_string())??;
                            if let Ok(mut rt) = state.runtime.write() {
                                rt.mic_muted = status.mic_muted;
                                rt.speaker_muted = status.speaker_muted;
                                rt.speaker_volume = status.speaker_volume;
                            }
                            emit_state_update(&app, &state);
                            Ok(())
                        }
                    }
                }
            }

            Action::PlaySound {
                file_path,
                volume,
                stop_previous,
                output_device,
            } => {
                let sb_settings = state
                    .config
                    .read()
                    .map(|c| c.settings.soundboard.clone())
                    .unwrap_or_default();
                tokio::task::spawn_blocking(move || {
                    soundboard.play(
                        file_path,
                        volume,
                        stop_previous,
                        output_device.as_deref(),
                        &sb_settings,
                    )
                })
                .await
                .map_err(|e| e.to_string())?
            }

            Action::StopAllSounds => {
                soundboard.stop_all();
                Ok(())
            }

            Action::ShellCommand {
                shell,
                command,
                hidden,
            } => tokio::task::spawn_blocking(move || {
                launcher::run_shell_command(shell, &command, hidden)
            })
            .await
            .map_err(|e| e.to_string())?,

            Action::HttpWebhook {
                method,
                url,
                headers,
                body,
            } => {
                let msg =
                    launcher::execute_http_webhook(&method, &url, &headers, body.as_deref())
                        .await?;
                emit_toast(&app, "success", msg);
                Ok(())
            }

            Action::ObsAction { command } => {
                let obs_settings = state
                    .config
                    .read()
                    .map(|c| c.settings.obs.clone())
                    .unwrap_or_default();
                let msg = obs::execute_obs_command(&obs_settings, &command).await?;
                state.obs_refresh_notify.notify_one();
                emit_toast(&app, "info", msg);
                Ok(())
            }

            Action::SystemPower { command } => {
                // Before locking/sleeping/switching desktop, Windows may intercept KeyUp on the
                // Lock Screen; clear pressed state proactively so buttons never appear stuck.
                state
                    .pressed_mask
                    .store(0, std::sync::atomic::Ordering::Relaxed);
                let _ = app.emit("numdeck://clear-pressed", ());
                tokio::task::spawn_blocking(move || launcher::execute_system_power(command))
                    .await
                    .map_err(|e| e.to_string())?
            }

            Action::OpenFolder { folder_id } => {
                let opened = {
                    let cfg = state.config.read().map_err(|e| e.to_string())?;
                    let mut rt = state.runtime.write().map_err(|e| e.to_string())?;
                    let exists = cfg
                        .profiles
                        .iter()
                        .find(|p| p.id == rt.active_profile_id)
                        .map(|p| p.folders.contains_key(&folder_id))
                        .unwrap_or(false);
                    if exists {
                        rt.folder_stack.push(folder_id);
                        true
                    } else {
                        false
                    }
                };
                if opened {
                    state.refresh_bound_mask();
                    emit_state_update(&app, &state);
                    hud.trigger_auto_peek(&app, &state);
                    Ok(())
                } else {
                    Err("Folder tidak ditemukan pada profil aktif".into())
                }
            }

            Action::FolderBack => {
                let popped = {
                    let mut rt = state.runtime.write().map_err(|e| e.to_string())?;
                    rt.folder_stack.pop().is_some()
                };
                if popped {
                    state.refresh_bound_mask();
                    emit_state_update(&app, &state);
                    hud.trigger_auto_peek(&app, &state);
                }
                Ok(())
            }

            Action::SwitchProfile { profile_id } => {
                let switched = {
                    let cfg = state.config.read().map_err(|e| e.to_string())?;
                    let mut rt = state.runtime.write().map_err(|e| e.to_string())?;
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
                if switched {
                    state.refresh_bound_mask();
                    emit_state_update(&app, &state);
                    hud.trigger_auto_peek(&app, &state);
                    Ok(())
                } else {
                    Err("Profil tidak ditemukan".into())
                }
            }

            Action::SwitchPage { target } => {
                {
                    let cfg = state.config.read().map_err(|e| e.to_string())?;
                    let mut rt = state.runtime.write().map_err(|e| e.to_string())?;
                    if let Some(profile) = cfg.profiles.iter().find(|p| p.id == rt.active_profile_id)
                    {
                        let count = profile.pages.len().max(1);
                        rt.folder_stack.clear();
                        rt.active_page_index = match target {
                            PageTarget::Next => (rt.active_page_index + 1) % count,
                            PageTarget::Previous => {
                                if rt.active_page_index == 0 {
                                    count - 1
                                } else {
                                    rt.active_page_index - 1
                                }
                            }
                            PageTarget::Index { index } => index.min(count - 1),
                        };
                    }
                }
                state.refresh_bound_mask();
                emit_state_update(&app, &state);
                hud.trigger_auto_peek(&app, &state);
                Ok(())
            }

            Action::ToggleHud => {
                hud.toggle_quick(&app, &state);
                emit_state_update(&app, &state);
                Ok(())
            }

            Action::MultiAction { steps } => {
                for step in steps {
                    execute_action(
                        app.clone(),
                        state.clone(),
                        soundboard.clone(),
                        hud.clone(),
                        step.action,
                    )
                    .await?;
                    if step.delay_ms > 0 {
                        tokio::time::sleep(Duration::from_millis(step.delay_ms)).await;
                    }
                }
                Ok(())
            }
        }
    })
}

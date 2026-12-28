pub mod actions;
pub mod commands;
pub mod companion;
pub mod config;
pub mod hook;
pub mod hud;
pub mod perf;
pub mod state;
pub mod tray;

use actions::soundboard::SoundboardHandle;
use actions::voice_bridge::{self, VoiceBridgeController};
use companion::MobileServerController;
use hook::HookHandle;
use hud::HudController;
use state::AppState;
use std::sync::{Arc, Mutex};
use tauri::{Manager, RunEvent, WindowEvent};
use tauri_plugin_autostart::MacosLauncher;

struct HookGuard(Mutex<Option<HookHandle>>);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let loaded_config = config::load_config();
    let start_minimized = loaded_config.settings.start_minimized;
    let initial_numlock = hook::is_numlock_currently_on();
    let app_state = Arc::new(AppState::new(loaded_config, initial_numlock));
    let soundboard = SoundboardHandle::spawn();
    let voice_bridge = Arc::new(VoiceBridgeController::spawn());
    let hud_controller = Arc::new(HudController::new());
    let mobile_controller = Arc::new(MobileServerController::new());

    let state_for_setup = app_state.clone();
    let sb_for_setup = soundboard.clone();
    let vb_for_setup = voice_bridge.clone();
    let hud_for_setup = hud_controller.clone();
    let mobile_for_setup = mobile_controller.clone();
    let state_for_window = app_state.clone();
    let state_for_run = app_state.clone();
    let hud_for_window = hud_controller.clone();
    let mobile_for_run = mobile_controller.clone();
    let vb_for_run = voice_bridge.clone();

    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            tray::show_main_window_async(app);
        }))
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            None,
        ))
        .plugin(tauri_plugin_dialog::init())
        .manage(app_state)
        .manage(soundboard)
        .manage(voice_bridge)
        .manage(hud_controller)
        .manage(mobile_controller)
        .invoke_handler(tauri::generate_handler![
            commands::get_state,
            commands::save_config,
            commands::set_deck_active,
            commands::set_recording_hotkey,
            commands::list_connected_keyboards,
            commands::set_detecting_keyboard,
            commands::set_recording_trigger,
            commands::switch_profile,
            commands::set_manual_profile_override,
            commands::switch_page,
            commands::enter_folder,
            commands::exit_folder,
            commands::test_action,
            commands::trigger_key,
            commands::media_transport,
            commands::get_audio_status,
            commands::list_audio_sessions,
            commands::set_selected_audio_app,
            commands::set_app_audio_volume,
            commands::toggle_app_audio_mute,
            commands::list_soundboard_devices,
            commands::test_soundboard_routing,
            commands::stop_all_sounds,
            commands::get_voice_bridge_status,
            commands::get_voice_bridge_level,
            commands::set_voice_bridge_enabled,
            commands::install_vb_cable,
            commands::restore_original_mic,
            commands::get_mobile_status,
            commands::regenerate_mobile_token,
            commands::open_mobile_firewall,
            commands::list_running_apps,
            commands::import_custom_icon,
            commands::extract_app_icon,
            commands::read_icon_data_url,
            commands::export_config_file,
            commands::import_config_file,
            commands::export_profile_template,
            commands::import_profile_template,
            commands::reset_settings_only,
            commands::reset_all_config,
            commands::test_obs_connection,
            commands::get_obs_scenes,
            commands::get_obs_metadata,
            commands::get_obs_scene_items,
            commands::get_obs_source_filters,
            commands::refresh_obs_status,
            commands::set_hud_mode,
            commands::hide_hud,
            commands::show_hud,
            commands::set_hud_minimized,
            commands::preview_hud_scale,
            commands::set_hud_scale,
            commands::preview_hud_bounds,
            commands::set_hud_bounds,
            commands::set_hud_opacity,
            commands::set_hud_always_on_top,
            commands::set_hud_click_through,
            commands::preview_hud_position,
            commands::save_hud_position,
            commands::reset_hud_position,
            commands::trigger_hud_peek,
            commands::quit_app,
        ])
        .on_window_event(move |window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main" {
                    let minimize = state_for_window
                        .config
                        .read()
                        .map(|c| c.settings.minimize_to_tray)
                        .unwrap_or(true);
                    if minimize {
                        // Eco Tray Mode: allow main WebView to close & release all WebView2 RAM;
                        // RunEvent::ExitRequested keeps the Rust daemon + hooks alive in System Tray.
                        perf::trim_process_working_set();
                    } else {
                        // Explicit quit when minimize_to_tray is disabled
                        window.app_handle().exit(0);
                    }
                } else if window.label() == "hud" {
                    // Closing HUD only turns Overlay Off; NumDeck keeps running in Tray
                    api.prevent_close();
                    let app_h = window.app_handle().clone();
                    let state_c = state_for_window.clone();
                    let hud_c = hud_for_window.clone();
                    tauri::async_runtime::spawn(async move {
                        hud_c.hide_now(&app_h, &state_c);
                        actions::emit_state_update(&app_h, &state_c);
                    });
                }
            }
        })
        .setup(move |app| {
            let handle = app.handle().clone();

            // Create main Studio window on startup only when not starting minimized in Tray
            if !start_minimized {
                tray::show_main_window(&handle);
            } else {
                perf::trim_process_working_set();
                tauri::async_runtime::spawn(async {
                    tokio::time::sleep(std::time::Duration::from_millis(2500)).await;
                    perf::trim_process_working_set();
                });
            }

            // Adaptive audio poller: syncs Windows Master Volume, Mic Mute, and per-app
            // Audio Mixer sessions while any UI (Studio or Overlay) is visible (every 1000ms),
            // and completely pauses WASAPI/COM polling (0% CPU) when hidden in System Tray.
            let state_audio = state_for_setup.clone();
            let handle_audio = handle.clone();
            let mobile_audio = mobile_for_setup.clone();
            tauri::async_runtime::spawn(async move {
                let mut first = true;
                let mut was_hidden = false;
                loop {
                    let any_ui_visible = handle_audio
                        .get_webview_window("main")
                        .map(|w| perf::is_window_visible_raw(&w))
                        .unwrap_or(false)
                        || handle_audio
                            .get_webview_window("hud")
                            .map(|w| perf::is_window_visible_raw(&w))
                            .unwrap_or(false)
                        || mobile_audio.connected_count() > 0;

                    if !any_ui_visible && !first {
                        was_hidden = true;
                        tokio::time::sleep(std::time::Duration::from_millis(1800)).await;
                        continue;
                    }

                    if let Ok((status, sessions, now_playing)) =
                        tokio::task::spawn_blocking(|| {
                            let (status, sessions) = actions::audio::query_full_audio_snapshot();
                            let now_playing = actions::media_session::query_now_playing();
                            (status, sessions, now_playing)
                        })
                        .await
                    {
                        let changed = if let Ok(mut rt) = state_audio.runtime.write() {
                            let next_selected = rt.selected_audio_app.clone().filter(|sel| {
                                sessions.iter().any(|s| s.app_id.eq_ignore_ascii_case(sel))
                            });
                            let diff = first
                                || was_hidden
                                || rt.mic_muted != status.mic_muted
                                || rt.speaker_muted != status.speaker_muted
                                || rt.speaker_volume != status.speaker_volume
                                || rt.selected_audio_app != next_selected
                                || rt.audio_sessions != sessions
                                || rt.now_playing != now_playing;
                            if diff {
                                rt.mic_muted = status.mic_muted;
                                rt.speaker_muted = status.speaker_muted;
                                rt.speaker_volume = status.speaker_volume;
                                rt.selected_audio_app = next_selected;
                                rt.audio_sessions = sessions;
                                rt.now_playing = now_playing;
                            }
                            diff
                        } else {
                            false
                        };
                        if changed {
                            first = false;
                            was_hidden = false;
                            let snapshot = state_audio.build_snapshot();
                            mobile_audio.broadcast_state(&snapshot);
                            let _ = tauri::Emitter::emit(
                                &handle_audio,
                                "numdeck://state-updated",
                                snapshot,
                            );
                        }
                    }
                    tokio::time::sleep(std::time::Duration::from_millis(1000)).await;
                }
            });

            // Adaptive OBS live status poller:
            // Pauses completely while hidden in System Tray or when no OBS keys are configured,
            // wakes instantly on any OBS button press/config change, and ticks every 1000ms while
            // connected so REC/LIVE timers, active scenes, mute badges, and source states stay live.
            let state_obs = state_for_setup.clone();
            let handle_obs = handle.clone();
            let mobile_obs = mobile_for_setup.clone();
            tauri::async_runtime::spawn(async move {
                loop {
                    let any_ui_visible = handle_obs
                        .get_webview_window("main")
                        .map(|w| perf::is_window_visible_raw(&w))
                        .unwrap_or(false)
                        || handle_obs
                            .get_webview_window("hud")
                            .map(|w| perf::is_window_visible_raw(&w))
                            .unwrap_or(false)
                        || mobile_obs.connected_count() > 0;

                    let (obs_settings, targets, currently_connected) = {
                        let cfg = state_obs.config.read().ok();
                        let targets = cfg
                            .as_ref()
                            .map(|c| actions::obs::collect_obs_watch_targets(c))
                            .unwrap_or_default();
                        let obs_settings = cfg
                            .map(|c| c.settings.obs.clone())
                            .unwrap_or_default();
                        let connected = state_obs
                            .runtime
                            .read()
                            .map(|rt| rt.obs_status.connected)
                            .unwrap_or(false);
                        (obs_settings, targets, connected)
                    };

                    if !any_ui_visible || !targets.has_any_obs {
                        if currently_connected {
                            if let Ok(mut rt) = state_obs.runtime.write() {
                                rt.obs_status = actions::obs::ObsLiveStatus::default();
                            }
                        }
                        tokio::select! {
                            _ = state_obs.obs_refresh_notify.notified() => {},
                            _ = tokio::time::sleep(std::time::Duration::from_millis(2000)) => {},
                        }
                        continue;
                    }

                    let next_status =
                        actions::obs::fetch_obs_live_status(&obs_settings, &targets).await;
                    let is_connected = next_status.connected;

                    let changed = if let Ok(mut rt) = state_obs.runtime.write() {
                        if rt.obs_status != next_status {
                            rt.obs_status = next_status;
                            true
                        } else {
                            false
                        }
                    } else {
                        false
                    };

                    if changed {
                        let snapshot = state_obs.build_snapshot();
                        mobile_obs.broadcast_state(&snapshot);
                        let _ = tauri::Emitter::emit(
                            &handle_obs,
                            "numdeck://state-updated",
                            snapshot,
                        );
                    }

                    let interval_ms = if is_connected { 1000 } else { 2500 };
                    tokio::select! {
                        _ = state_obs.obs_refresh_notify.notified() => {
                            // Tiny settle delay so OBS finishes state transitions before query
                            tokio::time::sleep(std::time::Duration::from_millis(75)).await;
                        },
                        _ = tokio::time::sleep(std::time::Duration::from_millis(interval_ms)) => {},
                    }
                }
            });

            // Setup System Tray
            tray::setup_tray(&handle, state_for_setup.clone(), hud_for_setup.clone())?;

            // Initialize non-activating Overlay HUD window + hover-unlock watcher for locked mode
            hud_for_setup.init_window(&handle, &state_for_setup);
            hud_for_setup.spawn_unlock_hover_watcher(handle.clone(), state_for_setup.clone());

            // Start Win32 Low-Level Keyboard Hook + Foreground App Watcher,
            // then start the lightweight out-of-process passthrough hook bridge so
            // Numpad shortcuts work even while the NumDeck Wann WebView2 window is focused.
            let (tx, rx) = tokio::sync::mpsc::unbounded_channel();
            let hook_handle = hook::start_hook(state_for_setup.clone(), tx);
            hook_handle.start_bridge();
            app.manage(HookGuard(Mutex::new(Some(hook_handle))));

            // Start Mobile Companion LAN server if enabled in config (otherwise populates IP list lazily)
            mobile_for_setup.sync_from_config(
                &handle,
                &state_for_setup,
                &sb_for_setup,
                &hud_for_setup,
            );

            // Crash-recovery & startup sync for Soundboard Voice Bridge (Mic + SFX -> Virtual Mic)
            {
                let sb_cfg = state_for_setup
                    .config
                    .read()
                    .map(|c| c.settings.soundboard.clone())
                    .unwrap_or_default();
                let vb_start = vb_for_setup.clone();
                tauri::async_runtime::spawn(async move {
                    let _ = tokio::task::spawn_blocking(move || {
                        voice_bridge::recover_orphaned_default_mic_on_startup(
                            sb_cfg.voice_bridge_enabled,
                        );
                        if sb_cfg.voice_bridge_enabled {
                            vb_start.sync_from_settings(&sb_cfg);
                        }
                    })
                    .await;
                });
            }

            // Spawn async action dispatcher
            actions::spawn_event_loop(
                handle.clone(),
                state_for_setup.clone(),
                sb_for_setup,
                hud_for_setup,
                rx,
            );

            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building NumDeck application");

    app.run(move |app_handle, event| match event {
        RunEvent::ExitRequested { api, code, .. } => {
            // Keep NumDeck alive in System Tray when all UI windows are closed (Eco Tray Mode),
            // while allowing explicit `app.exit(0)` from Tray Quit / Settings Quit to terminate.
            if code.is_none() {
                let keep_in_tray = state_for_run
                    .config
                    .read()
                    .map(|c| c.settings.minimize_to_tray)
                    .unwrap_or(true);
                if keep_in_tray {
                    api.prevent_exit();
                    perf::trim_process_working_set();
                }
            }
        }
        RunEvent::Exit => {
            vb_for_run.shutdown_and_restore();
            mobile_for_run.stop();
            if let Some(guard) = app_handle.try_state::<HookGuard>() {
                if let Ok(mut slot) = guard.0.lock() {
                    if let Some(h) = slot.take() {
                        h.stop();
                    }
                }
            }
        }
        _ => {}
    });
}

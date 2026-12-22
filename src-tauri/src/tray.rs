use crate::actions;
use crate::actions::input::set_physical_numlock;
use crate::config;
use crate::config::schema::{HudMode, KeyboardInputMode, ToggleMode};
use crate::hud::HudController;
use crate::perf;
use crate::state::AppState;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex, OnceLock};
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::window::Color;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

pub const TRAY_ID: &str = "numdeck-tray";

fn is_indonesian(state: &AppState) -> bool {
    state
        .config
        .read()
        .map(|c| c.settings.language.eq_ignore_ascii_case("id"))
        .unwrap_or(false)
}

fn tray_tooltip(state: &AppState) -> String {
    let active = state.deck_active.load(Ordering::Relaxed);
    let id_lang = is_indonesian(state);
    let mobile_count = state
        .runtime
        .read()
        .map(|rt| {
            if rt.mobile_status.running {
                rt.mobile_status.connected_clients
            } else {
                0
            }
        })
        .unwrap_or(0);
    let base = match (id_lang, active) {
        (true, true) => "NumDeck — Deck Mode AKTIF",
        (true, false) => "NumDeck — Mode Ketik Normal",
        (false, true) => "NumDeck — Deck Mode ACTIVE",
        (false, false) => "NumDeck — Typing Mode",
    };
    if mobile_count > 0 {
        if id_lang {
            format!("{base} · HP Tersambung ({mobile_count})")
        } else {
            format!("{base} · Mobile Connected ({mobile_count})")
        }
    } else {
        base.to_string()
    }
}

fn build_tray_menu(app: &AppHandle, state: &AppState) -> tauri::Result<Menu<tauri::Wry>> {
    let deck_active = state.deck_active.load(Ordering::Relaxed);

    let (
        lang_id,
        profiles,
        active_profile_id,
        hud_mode,
        click_through,
        always_on_top,
        hud_minimized,
        hud_scale,
        hud_opacity,
        mobile_running,
        mobile_clients,
    ) = {
        let cfg = state.config.read().unwrap();
        let rt = state.runtime.read().unwrap();
        (
            cfg.settings.language.eq_ignore_ascii_case("id"),
            cfg.profiles
                .iter()
                .map(|p| (p.id.clone(), p.name.clone()))
                .collect::<Vec<_>>(),
            rt.active_profile_id.clone(),
            cfg.settings.hud.mode,
            cfg.settings.hud.click_through,
            cfg.settings.hud.always_on_top,
            cfg.settings.hud.minimized,
            cfg.settings.hud.scale,
            cfg.settings.hud.opacity,
            rt.mobile_status.running,
            rt.mobile_status.connected_clients,
        )
    };

    let tr = |en: &'static str, id: &'static str| if lang_id { id } else { en };
    let mark = |cond: bool| if cond { "✓ " } else { "   " };

    let toggle_label = if deck_active {
        tr("● Deck Mode: ACTIVE (Pause)", "● Deck Mode: AKTIF (Matikan)")
    } else {
        tr("○ Deck Mode: PAUSED (Activate)", "○ Deck Mode: NONAKTIF (Aktifkan)")
    };
    let toggle_item = MenuItem::with_id(app, "tray-toggle-deck", toggle_label, true, None::<&str>)?;

    // Quick 1-click Overlay HUD Show/Hide right at top level of Tray menu
    let quick_hud_label = if hud_mode == HudMode::Pinned {
        tr("Hide Overlay HUD", "Sembunyikan Overlay HUD")
    } else {
        tr("Show Overlay HUD (Pinned)", "Tampilkan Overlay HUD (Pinned)")
    };
    let quick_hud_item =
        MenuItem::with_id(app, "tray-hud::toggle_visible", quick_hud_label, true, None::<&str>)?;

    let profiles_submenu = Submenu::new(app, tr("Active Profile", "Profil Aktif"), true)?;
    for (id, name) in profiles {
        let prefix = if id == active_profile_id { "✓ " } else { "   " };
        let item = MenuItem::with_id(
            app,
            format!("tray-profile::{id}"),
            format!("{prefix}{name}"),
            true,
            None::<&str>,
        )?;
        profiles_submenu.append(&item)?;
    }

    let hud_submenu = Submenu::new(app, tr("Overlay HUD", "Atur Overlay HUD"), true)?;

    let min_label = if hud_minimized && hud_mode == HudMode::Pinned {
        tr("Restore Overlay (Full Size)", "Pulihkan Overlay (Ukuran Penuh)")
    } else {
        tr("Minimize Overlay (Compact Bar)", "Minimize Overlay (Bar Ringkas)")
    };
    hud_submenu.append(&MenuItem::with_id(
        app,
        "tray-hud::toggle_minimize",
        min_label,
        true,
        None::<&str>,
    )?)?;
    hud_submenu.append(&MenuItem::with_id(
        app,
        "tray-hud::peek_now",
        tr("Peek Overlay Now", "Intip Overlay Sekarang (Peek)"),
        true,
        None::<&str>,
    )?)?;
    hud_submenu.append(&PredefinedMenuItem::separator(app)?)?;
    hud_submenu.append(&MenuItem::with_id(
        app,
        "tray-hud::pinned",
        format!(
            "{}{}",
            mark(hud_mode == HudMode::Pinned),
            tr("Mode: Pinned (Always Visible)", "Mode: Pinned (Selalu Tampil)")
        ),
        true,
        None::<&str>,
    )?)?;
    hud_submenu.append(&MenuItem::with_id(
        app,
        "tray-hud::auto_peek",
        format!(
            "{}{}",
            mark(hud_mode == HudMode::AutoPeek),
            tr("Mode: Auto-Peek (Flash Briefly)", "Mode: Auto-Peek (Muncul Sekilas)")
        ),
        true,
        None::<&str>,
    )?)?;
    hud_submenu.append(&MenuItem::with_id(
        app,
        "tray-hud::off",
        format!(
            "{}{}",
            mark(hud_mode == HudMode::Off),
            tr("Mode: Hidden (Off)", "Mode: Tersembunyi (Off)")
        ),
        true,
        None::<&str>,
    )?)?;

    let size_submenu = Submenu::new(app, tr("Overlay Size", "Ukuran Overlay"), true)?;
    for (id, label_en, label_id, target_scale) in [
        ("tray-hud::scale::0.80", "Small (80%)", "Kecil (80%)", 0.80_f32),
        ("tray-hud::scale::1.00", "Normal (100%)", "Normal (100%)", 1.00_f32),
        ("tray-hud::scale::1.20", "Large (120%)", "Besar (120%)", 1.20_f32),
        ("tray-hud::scale::1.45", "Extra Large (145%)", "Sangat Besar (145%)", 1.45_f32),
    ] {
        let active_size = (hud_scale - target_scale).abs() < 0.06;
        size_submenu.append(&MenuItem::with_id(
            app,
            id,
            format!("{}{}", mark(active_size), tr(label_en, label_id)),
            true,
            None::<&str>,
        )?)?;
    }

    let opacity_submenu = Submenu::new(
        app,
        tr("Overlay Opacity", "Transparansi Overlay (Opacity)"),
        true,
    )?;
    for (id, label_en, label_id, target_op) in [
        ("tray-hud::opacity::0.25", "Very Transparent (25%)", "Sangat Transparan (25%)", 0.25_f32),
        ("tray-hud::opacity::0.50", "Transparent (50%)", "Transparan (50%)", 0.50_f32),
        ("tray-hud::opacity::0.75", "Semi-Transparent (75%)", "Semi-Transparan (75%)", 0.75_f32),
        ("tray-hud::opacity::0.92", "Standard (92%)", "Standar (92%)", 0.92_f32),
        ("tray-hud::opacity::1.00", "Solid (100%)", "Solid Penuh (100%)", 1.00_f32),
    ] {
        let active_op = (hud_opacity - target_op).abs() < 0.04;
        opacity_submenu.append(&MenuItem::with_id(
            app,
            id,
            format!("{}{}", mark(active_op), tr(label_en, label_id)),
            true,
            None::<&str>,
        )?)?;
    }

    hud_submenu.append(&PredefinedMenuItem::separator(app)?)?;
    hud_submenu.append(&size_submenu)?;
    hud_submenu.append(&opacity_submenu)?;
    hud_submenu.append(&MenuItem::with_id(
        app,
        "tray-hud::always_on_top",
        format!(
            "{}{}",
            mark(always_on_top),
            tr("Always on Top", "Selalu di Atas (Always on Top)")
        ),
        true,
        None::<&str>,
    )?)?;
    hud_submenu.append(&MenuItem::with_id(
        app,
        "tray-hud::click_through",
        format!(
            "{}{}",
            mark(click_through),
            tr("Click-Through Lock", "Kunci Klik-Tembus (Click-Through)")
        ),
        true,
        None::<&str>,
    )?)?;
    hud_submenu.append(&MenuItem::with_id(
        app,
        "tray-hud::reset_pos",
        tr("Reset Overlay Position", "Reset Posisi Overlay"),
        true,
        None::<&str>,
    )?)?;

    // Language submenu right inside System Tray
    let lang_submenu = Submenu::new(app, tr("Language / Bahasa", "Bahasa / Language"), true)?;
    lang_submenu.append(&MenuItem::with_id(
        app,
        "tray-lang::en",
        format!("{}English (Default)", mark(!lang_id)),
        true,
        None::<&str>,
    )?)?;
    lang_submenu.append(&MenuItem::with_id(
        app,
        "tray-lang::id",
        format!("{}Bahasa Indonesia", mark(lang_id)),
        true,
        None::<&str>,
    )?)?;

    let mobile_status_item = if mobile_running {
        let label = if mobile_clients > 0 {
            if lang_id {
                format!("● Mobile Remote: {mobile_clients} HP Tersambung")
            } else {
                format!("● Mobile Remote: {mobile_clients} Connected")
            }
        } else {
            tr(
                "○ Mobile Remote: Ready (Waiting)",
                "○ Mobile Remote: Siap (Menunggu HP)",
            )
            .to_string()
        };
        Some(MenuItem::with_id(
            app,
            "tray-mobile-status",
            label,
            false,
            None::<&str>,
        )?)
    } else {
        None
    };

    let open_item = MenuItem::with_id(
        app,
        "tray-open-studio",
        tr("Open NumDeck Wann", "Buka NumDeck Wann"),
        true,
        None::<&str>,
    )?;
    let quit_item = MenuItem::with_id(
        app,
        "tray-quit",
        tr("Quit NumDeck", "Keluar NumDeck"),
        true,
        None::<&str>,
    )?;

    let sep1 = PredefinedMenuItem::separator(app)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let mut items: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = vec![
        &toggle_item,
        &quick_hud_item,
    ];
    if let Some(ref m_item) = mobile_status_item {
        items.push(m_item);
    }
    items.extend_from_slice(&[
        &sep1,
        &profiles_submenu,
        &hud_submenu,
        &lang_submenu,
        &sep2,
        &open_item,
        &quit_item,
    ]);

    let menu = Menu::with_items(app, &items)?;

    Ok(menu)
}

static MAIN_CREATE_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

/// Shows the existing `main` Studio window or rebuilds it on demand (Eco Tray Mode).
/// IMPORTANT: Always call off the Win32 main UI thread (e.g. via `show_main_window_async`),
/// OR during `setup()` before the event loop blocks, so WebView2 init never deadlocks!
pub fn show_main_window(app: &AppHandle) {
    let lock = MAIN_CREATE_LOCK.get_or_init(|| Mutex::new(()));
    let _guard = lock.lock().ok();

    if let Some(win) = app.get_webview_window("main") {
        let _ = win.unminimize();
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }

    // Eco Tray Mode: rebuild the main Studio WebView cleanly on demand
    let builder = WebviewWindowBuilder::new(
        app,
        "main",
        WebviewUrl::App("index.html?window=main".into()),
    )
    .title("NumDeck Wann")
    .inner_size(1220.0, 780.0)
    .min_inner_size(980.0, 640.0)
    .center()
    .resizable(true)
    .decorations(true)
    .background_color(Color(12, 14, 20, 255))
    .additional_browser_args(perf::WEBVIEW_BROWSER_ARGS);

    if let Ok(win) = builder.build() {
        if let Some(icon) = app.default_window_icon() {
            let _ = win.set_icon(icon.clone());
        }
        perf::apply_low_memory_mode(&win);
        let _ = win.show();
        let _ = win.set_focus();
    }
}

/// Safe non-blocking variant for synchronous callbacks (Tray click, Tray menu, Single-Instance).
pub fn show_main_window_async(app: &AppHandle) {
    let app_c = app.clone();
    tauri::async_runtime::spawn(async move {
        show_main_window(&app_c);
    });
}

pub fn setup_tray(
    app: &AppHandle,
    state: Arc<AppState>,
    hud: Arc<HudController>,
) -> tauri::Result<()> {
    let menu = build_tray_menu(app, &state)?;
    let tooltip = tray_tooltip(&state);

    let state_ev = state.clone();
    let hud_ev = hud.clone();

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip(tooltip)
        .show_menu_on_left_click(false)
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window_async(tray.app_handle());
            }
        })
        .on_menu_event(move |app, event| {
            let id = event.id.as_ref().to_string();
            if id == "tray-open-studio" {
                show_main_window_async(app);
                return;
            } else if id == "tray-quit" {
                app.exit(0);
                return;
            }
            // Dispatch all Tray menu actions off the Win32 main thread so lazy WebView2
            // window creation (HUD / Studio) can NEVER deadlock the UI event loop!
            let app_c = app.clone();
            let state_c = state_ev.clone();
            let hud_c = hud_ev.clone();
            tauri::async_runtime::spawn(async move {
                let id = id.as_str();
                if let Some(lang_code) = id.strip_prefix("tray-lang::") {
                    if matches!(lang_code, "en" | "id") {
                        if let Ok(mut cfg) = state_c.config.write() {
                            cfg.settings.language = lang_code.to_string();
                            let _ = config::save_config(&cfg);
                        }
                        actions::emit_state_update(&app_c, &state_c);
                    }
                } else if id == "tray-toggle-deck" {
                    let mode = ToggleMode::from_u8(state_c.toggle_mode.load(Ordering::Relaxed));
                    let kb_mode =
                        KeyboardInputMode::from_u8(state_c.keyboard_mode.load(Ordering::Relaxed));
                    let ignore_nl_dedicated = kb_mode == KeyboardInputMode::SpecificDevice
                        && state_c.dedicated_ignore_numlock.load(Ordering::Relaxed);
                    let target_active = !state_c.deck_active.load(Ordering::Relaxed);
                    state_c.pressed_mask.store(0, Ordering::Relaxed);
                    if ignore_nl_dedicated
                        || matches!(mode, ToggleMode::CustomHotkey | ToggleMode::AlwaysOn)
                    {
                        state_c
                            .manual_deck_override
                            .store(!target_active, Ordering::Relaxed);
                        state_c.deck_active.store(target_active, Ordering::Relaxed);
                    } else {
                        let desired_nl = match mode {
                            ToggleMode::NumLockOff => !target_active,
                            ToggleMode::NumLockOn => target_active,
                            ToggleMode::CustomHotkey | ToggleMode::AlwaysOn => false,
                        };
                        let actual_nl = set_physical_numlock(desired_nl);
                        state_c.numlock_on.store(actual_nl, Ordering::Relaxed);
                        state_c.deck_active.store(target_active, Ordering::Relaxed);
                        state_c
                            .manual_deck_override
                            .store(actual_nl != desired_nl, Ordering::Relaxed);
                    }
                    actions::emit_state_update(&app_c, &state_c);
                    if target_active {
                        hud_c.trigger_auto_peek(&app_c, &state_c);
                    } else {
                        hud_c.sync_visibility(&app_c, &state_c);
                    }
                } else if let Some(profile_id) = id.strip_prefix("tray-profile::") {
                    if let Ok(mut rt) = state_c.runtime.write() {
                        rt.active_profile_id = profile_id.to_string();
                        rt.active_page_index = 0;
                        rt.folder_stack.clear();
                        rt.manual_profile_override = true;
                    }
                    state_c.refresh_bound_mask();
                    actions::emit_state_update(&app_c, &state_c);
                    hud_c.trigger_auto_peek(&app_c, &state_c);
                } else if let Some(hud_cmd) = id.strip_prefix("tray-hud::") {
                    match hud_cmd {
                        "toggle_visible" => {
                            hud_c.toggle_quick(&app_c, &state_c);
                            actions::emit_state_update(&app_c, &state_c);
                        }
                        "toggle_minimize" => {
                            let (is_pinned, is_min) = state_c
                                .config
                                .read()
                                .map(|c| {
                                    (c.settings.hud.mode == HudMode::Pinned, c.settings.hud.minimized)
                                })
                                .unwrap_or((false, false));
                            let next_min = if is_pinned { !is_min } else { true };
                            hud_c.set_minimized(&app_c, &state_c, next_min);
                            actions::emit_state_update(&app_c, &state_c);
                        }
                        "peek_now" => {
                            if let Ok(mut cfg) = state_c.config.write() {
                                cfg.settings.hud.mode = HudMode::AutoPeek;
                                let _ = config::save_config(&cfg);
                            }
                            hud_c.trigger_auto_peek(&app_c, &state_c);
                            actions::emit_state_update(&app_c, &state_c);
                        }
                        "reset_pos" => {
                            hud_c.reset_position(&app_c, &state_c);
                            actions::emit_state_update(&app_c, &state_c);
                        }
                        other if other.starts_with("scale::") => {
                            if let Some(val_str) = other.strip_prefix("scale::") {
                                if let Ok(scale_val) = val_str.parse::<f32>() {
                                    hud_c.set_scale(&app_c, &state_c, scale_val);
                                    actions::emit_state_update(&app_c, &state_c);
                                }
                            }
                        }
                        other if other.starts_with("opacity::") => {
                            if let Some(val_str) = other.strip_prefix("opacity::") {
                                if let Ok(op_val) = val_str.parse::<f32>() {
                                    if let Ok(mut cfg) = state_c.config.write() {
                                        cfg.settings.hud.opacity = op_val.clamp(0.10, 1.0);
                                        let _ = config::save_config(&cfg);
                                    }
                                    actions::emit_state_update(&app_c, &state_c);
                                }
                            }
                        }
                        "always_on_top" => {
                            let next_aot = state_c
                                .config
                                .read()
                                .map(|c| !c.settings.hud.always_on_top)
                                .unwrap_or(true);
                            hud_c.set_always_on_top(&app_c, &state_c, next_aot);
                            actions::emit_state_update(&app_c, &state_c);
                        }
                        "click_through" => {
                            let next_ct = state_c
                                .config
                                .read()
                                .map(|c| !c.settings.hud.click_through)
                                .unwrap_or(false);
                            hud_c.set_click_through(&app_c, &state_c, next_ct);
                            actions::emit_state_update(&app_c, &state_c);
                        }
                        _ => {
                            if let Ok(mut cfg) = state_c.config.write() {
                                match hud_cmd {
                                    "auto_peek" => cfg.settings.hud.mode = HudMode::AutoPeek,
                                    "pinned" => cfg.settings.hud.mode = HudMode::Pinned,
                                    "off" => cfg.settings.hud.mode = HudMode::Off,
                                    _ => {}
                                }
                                let _ = config::save_config(&cfg);
                            }
                            hud_c.sync_visibility(&app_c, &state_c);
                            actions::emit_state_update(&app_c, &state_c);
                        }
                    }
                }
            });
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

pub fn refresh_tray_menu(app: &AppHandle, state: &AppState) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        if let Ok(menu) = build_tray_menu(app, state) {
            let _ = tray.set_menu(Some(menu));
        }
        let _ = tray.set_tooltip(Some(tray_tooltip(state)));
    }
}

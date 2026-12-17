use crate::config;
use crate::config::schema::{HudMode, HudSettings};
use crate::perf;
use crate::state::AppState;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{
    AppHandle, LogicalSize, Manager, PhysicalPosition, Position, Size, WebviewUrl,
    WebviewWindowBuilder,
};
use tokio::sync::Notify;

#[cfg(windows)]
use windows::Win32::Foundation::{HWND, POINT, RECT};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    GetCursorPos, GetForegroundWindow, GetWindowLongW, GetWindowRect, IsWindowVisible,
    SetWindowLongW, SetWindowPos, ShowWindow, GWL_EXSTYLE, HWND_NOTOPMOST, HWND_TOPMOST,
    SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_NOZORDER, SW_HIDE,
    SW_SHOWNOACTIVATE, WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST,
    WS_EX_TRANSPARENT,
};

pub const HUD_BASE_WIDTH: f64 = 320.0;
pub const HUD_BASE_HEIGHT: f64 = 462.0;
pub const HUD_MIN_WIDTH: f64 = 230.0;
pub const HUD_MAX_WIDTH: f64 = 660.0;
pub const HUD_MIN_HEIGHT: f64 = 300.0;
pub const HUD_MAX_HEIGHT: f64 = 860.0;
pub const HUD_MINI_WIDTH: f64 = 276.0;
pub const HUD_MINI_HEIGHT: f64 = 52.0;
pub const HUD_MIN_SCALE: f32 = 0.75;
pub const HUD_MAX_SCALE: f32 = 1.65;

pub fn clamp_hud_scale(scale: f32) -> f32 {
    if !scale.is_finite() {
        return 1.0;
    }
    scale.clamp(HUD_MIN_SCALE, HUD_MAX_SCALE)
}

pub fn clamp_hud_dims(width: f64, height: f64) -> (f64, f64) {
    let w = if width.is_finite() {
        width.clamp(HUD_MIN_WIDTH, HUD_MAX_WIDTH).round()
    } else {
        HUD_BASE_WIDTH
    };
    let h = if height.is_finite() {
        height.clamp(HUD_MIN_HEIGHT, HUD_MAX_HEIGHT).round()
    } else {
        HUD_BASE_HEIGHT
    };
    (w, h)
}

pub fn effective_full_dims(hud: &HudSettings) -> (f64, f64) {
    let s = clamp_hud_scale(hud.scale) as f64;
    let w = hud.width.unwrap_or((HUD_BASE_WIDTH * s).round());
    let h = hud.height.unwrap_or((HUD_BASE_HEIGHT * s).round());
    clamp_hud_dims(w, h)
}

pub struct HudController {
    peek_gen: AtomicU64,
    lock_notify: Arc<Notify>,
    create_lock: Mutex<()>,
}

impl HudController {
    pub fn new() -> Self {
        Self {
            peek_gen: AtomicU64::new(0),
            lock_notify: Arc::new(Notify::new()),
            create_lock: Mutex::new(()),
        }
    }

    /// Lazily creates the floating `hud` WebView window only when actually needed (Pinned or
    /// Auto-Peek), saving an entire WebView2 renderer process (~65 MB RAM) whenever HUD is Off.
    /// IMPORTANT: Must ALWAYS be invoked off the Win32 main UI thread (e.g. from `async` Tauri
    /// commands or `tauri::async_runtime::spawn`) so WebView2's async init never deadlocks!
    fn ensure_hud_window(&self, app: &AppHandle, state: &AppState) -> Option<tauri::WebviewWindow> {
        let _guard = self.create_lock.lock().ok();
        if let Some(existing) = app.get_webview_window("hud") {
            return Some(existing);
        }

        let win = WebviewWindowBuilder::new(
            app,
            "hud",
            WebviewUrl::App("index.html?window=hud".into()),
        )
        .title("NumDeck HUD")
        .inner_size(HUD_BASE_WIDTH, HUD_BASE_HEIGHT)
        .decorations(false)
        .transparent(true)
        .always_on_top(false)
        .skip_taskbar(true)
        .resizable(false)
        .visible(false)
        .focused(false)
        .shadow(false)
        .additional_browser_args(perf::WEBVIEW_BROWSER_ARGS)
        .build()
        .ok()?;

        #[cfg(windows)]
        if let Ok(raw_hwnd) = win.hwnd() {
            unsafe {
                let hwnd = HWND(raw_hwnd.0 as *mut std::ffi::c_void);
                let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE);
                let next_style = ex_style | (WS_EX_NOACTIVATE.0 as i32) | (WS_EX_TOOLWINDOW.0 as i32);
                SetWindowLongW(hwnd, GWL_EXSTYLE, next_style);
            }
        }

        perf::apply_low_memory_mode(&win);
        self.position_window(&win, state);
        let initial_aot = state
            .config
            .read()
            .map(|c| c.settings.hud.always_on_top)
            .unwrap_or(true);
        Self::apply_always_on_top_raw(&win, initial_aot);
        Some(win)
    }

    /// Initializes the HUD at startup only if `HudMode::Pinned` is active; otherwise keeps
    /// zero HUD WebView2 processes in memory until the user shows or auto-peeks the overlay.
    pub fn init_window(&self, app: &AppHandle, state: &AppState) {
        let (mode, initial_aot) = state
            .config
            .read()
            .map(|c| (c.settings.hud.mode, c.settings.hud.always_on_top))
            .unwrap_or((HudMode::AutoPeek, true));

        if mode != HudMode::Pinned {
            return;
        }

        self.sync_visibility(app, state);
        if !initial_aot {
            if let Some(win) = app.get_webview_window("hud") {
                Self::place_behind_foreground_raw(&win);
            }
        }
    }

    fn dimensions_for(&self, hud: &HudSettings, minimized: bool) -> (f64, f64) {
        if minimized {
            (HUD_MINI_WIDTH, HUD_MINI_HEIGHT)
        } else {
            effective_full_dims(hud)
        }
    }

    /// Applies size (and optional physical position) atomically via Win32 `SetWindowPos`
    /// for flicker-free dragging on all 8 edges & corners.
    fn apply_bounds_raw(
        &self,
        win: &tauri::WebviewWindow,
        pos: Option<(i32, i32)>,
        width_logical: f64,
        height_logical: f64,
    ) {
        #[cfg(windows)]
        if let Ok(raw_hwnd) = win.hwnd() {
            let scale = win.scale_factor().unwrap_or(1.0);
            let w_px = (width_logical * scale).round() as i32;
            let h_px = (height_logical * scale).round() as i32;
            unsafe {
                let hwnd = HWND(raw_hwnd.0 as *mut std::ffi::c_void);
                let (x, y, flags) = match pos {
                    Some((px, py)) => (px, py, SWP_NOZORDER | SWP_NOACTIVATE),
                    None => (0, 0, SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOMOVE),
                };
                let _ = SetWindowPos(hwnd, None, x, y, w_px, h_px, flags);
                return;
            }
        }

        let _ = win.set_size(Size::Logical(LogicalSize {
            width: width_logical,
            height: height_logical,
        }));
        if let Some((x, y)) = pos {
            let _ = win.set_position(Position::Physical(PhysicalPosition { x, y }));
        }
    }

    fn apply_size(
        &self,
        win: &tauri::WebviewWindow,
        hud: &HudSettings,
        minimized: bool,
        clamp_bounds: bool,
    ) {
        let (width, height) = self.dimensions_for(hud, minimized);
        self.apply_bounds_raw(win, None, width, height);

        if clamp_bounds && !minimized {
            if let (Ok(pos), Ok(Some(monitor))) = (win.outer_position(), win.current_monitor()) {
                let mon_scale = monitor.scale_factor();
                let mon_pos = monitor.position();
                let mon_size = monitor.size();
                let w_px = (width * mon_scale) as i32;
                let h_px = (height * mon_scale) as i32;
                let max_x = mon_pos.x + (mon_size.width as i32) - w_px - 8;
                let max_y = mon_pos.y + (mon_size.height as i32) - h_px - 44;
                let clamped_x = pos.x.clamp(mon_pos.x + 8, max_x.max(mon_pos.x + 8));
                let clamped_y = pos.y.clamp(mon_pos.y + 8, max_y.max(mon_pos.y + 8));
                if clamped_x != pos.x || clamped_y != pos.y {
                    let _ = win.set_position(Position::Physical(PhysicalPosition {
                        x: clamped_x,
                        y: clamped_y,
                    }));
                }
            }
        }
    }

    fn position_window(&self, win: &tauri::WebviewWindow, state: &AppState) {
        let hud_cfg = state
            .config
            .read()
            .map(|c| c.settings.hud.clone())
            .unwrap_or_default();

        self.apply_size(win, &hud_cfg, hud_cfg.minimized, false);

        if let (Some(x), Some(y)) = (hud_cfg.x, hud_cfg.y) {
            let _ = win.set_position(Position::Physical(PhysicalPosition { x, y }));
            return;
        }

        // Default position: bottom-right margin of primary monitor
        if let Ok(Some(monitor)) = win.primary_monitor() {
            let size = monitor.size();
            let pos = monitor.position();
            let mon_scale = monitor.scale_factor();
            let (w_logical, h_logical) = self.dimensions_for(&hud_cfg, hud_cfg.minimized);
            let hud_w = (w_logical * mon_scale) as i32;
            let hud_h = (h_logical * mon_scale) as i32;
            let margin_x = (24.0 * mon_scale) as i32;
            let margin_y = (68.0 * mon_scale) as i32;
            let x = pos.x + (size.width as i32) - hud_w - margin_x;
            let y = pos.y + (size.height as i32) - hud_h - margin_y;
            let _ = win.set_position(Position::Physical(PhysicalPosition { x, y }));
        }
    }

    /// Toggles Win32 `WS_EX_TRANSPARENT` directly on the HUD HWND without calling Tauri/tao's
    /// `set_ignore_cursor_events` (which re-applies `tao`'s cached `WindowFlags` and strips
    /// `WS_VISIBLE` / `WS_EX_NOACTIVATE` / `WS_EX_TOOLWINDOW`, causing the HUD to vanish!).
    fn apply_click_through_raw(win: &tauri::WebviewWindow, click_through: bool) {
        #[cfg(windows)]
        if let Ok(raw_hwnd) = win.hwnd() {
            unsafe {
                let hwnd = HWND(raw_hwnd.0 as *mut std::ffi::c_void);
                let ex = GetWindowLongW(hwnd, GWL_EXSTYLE);
                let mut next = ex | (WS_EX_NOACTIVATE.0 as i32) | (WS_EX_TOOLWINDOW.0 as i32);
                if click_through {
                    next |= (WS_EX_LAYERED.0 as i32) | (WS_EX_TRANSPARENT.0 as i32);
                } else {
                    next &= !(WS_EX_TRANSPARENT.0 as i32);
                }
                if next != ex {
                    SetWindowLongW(hwnd, GWL_EXSTYLE, next);
                    let _ = SetWindowPos(
                        hwnd,
                        None,
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED,
                    );
                }
                return;
            }
        }
        let _ = win.set_ignore_cursor_events(click_through);
    }

    /// Sets or clears Win32 `HWND_TOPMOST` (`WS_EX_TOPMOST`) directly via `SetWindowPos`
    /// without invoking `tao::WindowState::set_window_flags` (preserving `WS_VISIBLE`,
    /// `WS_EX_NOACTIVATE`, `WS_EX_TOOLWINDOW`, and `WS_EX_TRANSPARENT`).
    /// When `always_on_top` is `false` and the window is already non-topmost, leaves Z-order
    /// untouched so unrelated HUD updates don't unexpectedly lift it in front of active apps.
    fn apply_always_on_top_raw(win: &tauri::WebviewWindow, always_on_top: bool) {
        #[cfg(windows)]
        if let Ok(raw_hwnd) = win.hwnd() {
            unsafe {
                let hwnd = HWND(raw_hwnd.0 as *mut std::ffi::c_void);
                let is_currently_topmost =
                    (GetWindowLongW(hwnd, GWL_EXSTYLE) & (WS_EX_TOPMOST.0 as i32)) != 0;
                if !always_on_top && !is_currently_topmost && IsWindowVisible(hwnd).as_bool() {
                    return;
                }
                let insert_after = if always_on_top {
                    HWND_TOPMOST
                } else {
                    HWND_NOTOPMOST
                };
                let _ = SetWindowPos(
                    hwnd,
                    insert_after,
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                );
                return;
            }
        }
        let _ = win.set_always_on_top(always_on_top);
    }

    fn show_no_activate(
        &self,
        win: &tauri::WebviewWindow,
        click_through: bool,
        always_on_top: bool,
    ) {
        Self::apply_click_through_raw(win, click_through);
        Self::apply_always_on_top_raw(win, always_on_top);
        #[cfg(windows)]
        if let Ok(raw_hwnd) = win.hwnd() {
            unsafe {
                let hwnd = HWND(raw_hwnd.0 as *mut std::ffi::c_void);
                let _ = ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                return;
            }
        }
        let _ = win.show();
    }

    /// Places the non-topmost HUD directly behind the current foreground window (if it is a
    /// regular non-topmost app window) so toggling Always-on-Top OFF immediately lets the HUD
    /// sit behind the active app instead of hovering above it until a window switch.
    fn place_behind_foreground_raw(win: &tauri::WebviewWindow) {
        #[cfg(windows)]
        if let Ok(raw_hwnd) = win.hwnd() {
            unsafe {
                let hwnd = HWND(raw_hwnd.0 as *mut std::ffi::c_void);
                let fg = GetForegroundWindow();
                if !fg.0.is_null() && fg != hwnd {
                    let fg_ex = GetWindowLongW(fg, GWL_EXSTYLE);
                    if (fg_ex & (WS_EX_TOPMOST.0 as i32)) == 0 {
                        let _ = SetWindowPos(
                            hwnd,
                            fg,
                            0,
                            0,
                            0,
                            0,
                            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                        );
                    }
                }
            }
        }
    }

    /// Updates Always-on-Top state in-place so the HUD can float above all apps
    /// (`true`) or behave like a regular window that sits behind active apps (`false`).
    pub fn set_always_on_top(&self, app: &AppHandle, state: &AppState, always_on_top: bool) {
        let (mode, click_through) = {
            if let Ok(mut cfg) = state.config.write() {
                cfg.settings.hud.always_on_top = always_on_top;
                let _ = config::save_config(&cfg);
                (cfg.settings.hud.mode, cfg.settings.hud.click_through)
            } else {
                (HudMode::Pinned, false)
            }
        };
        if let Some(win) = app.get_webview_window("hud") {
            match mode {
                HudMode::Pinned => self.show_no_activate(&win, click_through, always_on_top),
                HudMode::AutoPeek | HudMode::Off => {
                    Self::apply_always_on_top_raw(&win, always_on_top);
                }
            }
            if !always_on_top {
                Self::place_behind_foreground_raw(&win);
            }
        }
    }

    /// Updates click-through (Lock) state in-place without hiding the overlay in Auto-Peek
    /// or stripping `WS_VISIBLE` in Pinned mode.
    pub fn set_click_through(&self, app: &AppHandle, state: &AppState, click_through: bool) {
        let (mode, always_on_top) = {
            if let Ok(mut cfg) = state.config.write() {
                cfg.settings.hud.click_through = click_through;
                let _ = config::save_config(&cfg);
                (cfg.settings.hud.mode, cfg.settings.hud.always_on_top)
            } else {
                (HudMode::Pinned, true)
            }
        };
        if let Some(win) = app.get_webview_window("hud") {
            match mode {
                HudMode::Pinned => self.show_no_activate(&win, click_through, always_on_top),
                HudMode::AutoPeek => Self::apply_click_through_raw(&win, click_through),
                HudMode::Off => Self::apply_click_through_raw(&win, click_through),
            }
        }
        self.lock_notify.notify_one();
    }

    fn hide_window(&self, win: &tauri::WebviewWindow) {
        #[cfg(windows)]
        if let Ok(raw_hwnd) = win.hwnd() {
            unsafe {
                let hwnd = HWND(raw_hwnd.0 as *mut std::ffi::c_void);
                let _ = ShowWindow(hwnd, SW_HIDE);
            }
        }
        let _ = win.hide();
    }

    pub fn sync_visibility(&self, app: &AppHandle, state: &AppState) {
        let hud_cfg = state
            .config
            .read()
            .map(|c| c.settings.hud.clone())
            .unwrap_or_default();

        match hud_cfg.mode {
            HudMode::Off => {
                let gen = self.peek_gen.fetch_add(1, Ordering::AcqRel) + 1;
                if let Some(win) = app.get_webview_window("hud") {
                    // Hide immediately, then destroy off-band after IPC settles so Off mode uses 0 MB RAM
                    self.hide_window(&win);
                    let app_c = app.clone();
                    let peek_ref = self.peek_gen.load(Ordering::Acquire);
                    if peek_ref == gen {
                        tauri::async_runtime::spawn(async move {
                            tokio::time::sleep(Duration::from_millis(80)).await;
                            if let Some(w) = app_c.get_webview_window("hud") {
                                if !perf::is_window_visible_raw(&w) {
                                    let _ = w.destroy();
                                    perf::trim_process_working_set();
                                }
                            }
                        });
                    }
                }
            }
            HudMode::Pinned => {
                self.peek_gen.fetch_add(1, Ordering::Relaxed);
                if let Some(win) = self.ensure_hud_window(app, state) {
                    self.apply_size(&win, &hud_cfg, hud_cfg.minimized, true);
                    self.show_no_activate(&win, hud_cfg.click_through, hud_cfg.always_on_top);
                }
            }
            HudMode::AutoPeek => {
                self.peek_gen.fetch_add(1, Ordering::Relaxed);
                if let Some(win) = app.get_webview_window("hud") {
                    self.hide_window(&win);
                }
            }
        }
        self.lock_notify.notify_one();
    }

    pub fn trigger_auto_peek(self: &Arc<Self>, app: &AppHandle, state: &Arc<AppState>) {
        let hud_cfg = state
            .config
            .read()
            .map(|c| c.settings.hud.clone())
            .unwrap_or_default();

        if hud_cfg.mode != HudMode::AutoPeek {
            return;
        }
        let Some(win) = self.ensure_hud_window(app, state) else {
            return;
        };

        let gen = self.peek_gen.fetch_add(1, Ordering::AcqRel) + 1;
        self.apply_size(&win, &hud_cfg, false, true);
        self.show_no_activate(&win, hud_cfg.click_through, hud_cfg.always_on_top);

        let duration = Duration::from_millis(hud_cfg.peek_duration_ms.clamp(800, 10_000));
        let app_c = app.clone();
        let state_c = state.clone();
        let this = self.clone();

        tauri::async_runtime::spawn(async move {
            tokio::time::sleep(duration).await;
            if this.peek_gen.load(Ordering::Acquire) == gen {
                let still_auto = state_c
                    .config
                    .read()
                    .map(|c| c.settings.hud.mode == HudMode::AutoPeek)
                    .unwrap_or(false);
                if still_auto {
                    if let Some(w) = app_c.get_webview_window("hud") {
                        this.hide_window(&w);
                    }
                }
            }
        });
    }

    /// Live drag preview without calling Windows WM_NCLBUTTONDOWN(HTCAPTION), avoiding focus/maximize quirks.
    pub fn preview_position(&self, app: &AppHandle, x: i32, y: i32) {
        if let Some(win) = app.get_webview_window("hud") {
            #[cfg(windows)]
            if let Ok(raw_hwnd) = win.hwnd() {
                unsafe {
                    let hwnd = HWND(raw_hwnd.0 as *mut std::ffi::c_void);
                    let _ = SetWindowPos(
                        hwnd,
                        None,
                        x,
                        y,
                        0,
                        0,
                        SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE,
                    );
                    return;
                }
            }
            let _ = win.set_position(Position::Physical(PhysicalPosition { x, y }));
        }
    }

    /// Live resize preview during border/corner drag without disk I/O spam.
    pub fn preview_bounds(
        &self,
        app: &AppHandle,
        x: Option<i32>,
        y: Option<i32>,
        width: f64,
        height: f64,
    ) {
        if let Some(win) = app.get_webview_window("hud") {
            let (w, h) = clamp_hud_dims(width, height);
            let pos = match (x, y) {
                (Some(px), Some(py)) => Some((px, py)),
                _ => None,
            };
            self.apply_bounds_raw(&win, pos, w, h);
        }
    }

    pub fn set_bounds(
        &self,
        app: &AppHandle,
        state: &AppState,
        x: Option<i32>,
        y: Option<i32>,
        width: f64,
        height: f64,
    ) {
        let (w, h) = clamp_hud_dims(width, height);
        let derived_scale = clamp_hud_scale((w / HUD_BASE_WIDTH).min(h / HUD_BASE_HEIGHT) as f32);
        let rounded_scale = (derived_scale * 100.0).round() / 100.0;

        let hud_snapshot = {
            if let Ok(mut cfg) = state.config.write() {
                cfg.settings.hud.width = Some(w);
                cfg.settings.hud.height = Some(h);
                cfg.settings.hud.scale = rounded_scale;
                if let (Some(px), Some(py)) = (x, y) {
                    cfg.settings.hud.x = Some(px);
                    cfg.settings.hud.y = Some(py);
                }
                if cfg.settings.hud.mode == HudMode::Pinned {
                    cfg.settings.hud.minimized = false;
                }
                let _ = config::save_config(&cfg);
                Some(cfg.settings.hud.clone())
            } else {
                None
            }
        };

        if let (Some(win), Some(hud_cfg)) = (app.get_webview_window("hud"), hud_snapshot) {
            let pos = match (x, y) {
                (Some(px), Some(py)) => Some((px, py)),
                _ => None,
            };
            if hud_cfg.mode == HudMode::Pinned && hud_cfg.minimized {
                self.apply_size(&win, &hud_cfg, true, false);
            } else {
                self.apply_bounds_raw(&win, pos, w, h);
            }
        }
    }

    pub fn preview_scale(&self, app: &AppHandle, scale: f32) {
        let s = clamp_hud_scale(scale) as f64;
        self.preview_bounds(
            app,
            None,
            None,
            (HUD_BASE_WIDTH * s).round(),
            (HUD_BASE_HEIGHT * s).round(),
        );
    }

    pub fn set_scale(&self, app: &AppHandle, state: &AppState, scale: f32) {
        let clamped = (clamp_hud_scale(scale) * 100.0).round() / 100.0;
        let w = (HUD_BASE_WIDTH * clamped as f64).round();
        let h = (HUD_BASE_HEIGHT * clamped as f64).round();
        let hud_snapshot = {
            if let Ok(mut cfg) = state.config.write() {
                cfg.settings.hud.scale = clamped;
                cfg.settings.hud.width = Some(w);
                cfg.settings.hud.height = Some(h);
                if cfg.settings.hud.mode == HudMode::Pinned {
                    cfg.settings.hud.minimized = false;
                }
                let _ = config::save_config(&cfg);
                Some(cfg.settings.hud.clone())
            } else {
                None
            }
        };

        if let (Some(win), Some(hud_cfg)) = (app.get_webview_window("hud"), hud_snapshot) {
            let is_min = hud_cfg.mode == HudMode::Pinned && hud_cfg.minimized;
            self.apply_size(&win, &hud_cfg, is_min, true);
        }
    }

    pub fn hide_now(&self, app: &AppHandle, state: &AppState) {
        if let Ok(mut cfg) = state.config.write() {
            cfg.settings.hud.mode = HudMode::Off;
            let _ = config::save_config(&cfg);
        }
        self.sync_visibility(app, state);
    }

    pub fn show_pinned(&self, app: &AppHandle, state: &AppState, minimized: Option<bool>) {
        if let Ok(mut cfg) = state.config.write() {
            cfg.settings.hud.mode = HudMode::Pinned;
            if let Some(m) = minimized {
                cfg.settings.hud.minimized = m;
            }
            let _ = config::save_config(&cfg);
        }
        self.sync_visibility(app, state);
    }

    pub fn set_minimized(&self, app: &AppHandle, state: &AppState, minimized: bool) {
        if let Ok(mut cfg) = state.config.write() {
            cfg.settings.hud.minimized = minimized;
            if cfg.settings.hud.mode != HudMode::Pinned {
                cfg.settings.hud.mode = HudMode::Pinned;
            }
            let _ = config::save_config(&cfg);
        }
        self.sync_visibility(app, state);
    }

    pub fn toggle_quick(self: &Arc<Self>, app: &AppHandle, state: &Arc<AppState>) {
        if let Ok(mut cfg) = state.config.write() {
            cfg.settings.hud.mode = match cfg.settings.hud.mode {
                HudMode::Pinned => HudMode::Off,
                HudMode::AutoPeek | HudMode::Off => HudMode::Pinned,
            };
            let _ = config::save_config(&cfg);
        }
        self.sync_visibility(app, state);
    }

    pub fn reset_position(&self, app: &AppHandle, state: &AppState) {
        if let Ok(mut cfg) = state.config.write() {
            cfg.settings.hud.x = None;
            cfg.settings.hud.y = None;
            cfg.settings.hud.width = None;
            cfg.settings.hud.height = None;
            cfg.settings.hud.scale = 1.0;
            let _ = config::save_config(&cfg);
        }
        if let Some(win) = app.get_webview_window("hud") {
            self.position_window(&win, state);
        }
    }

    /// Background watcher that keeps the locked (click-through) HUD 100% click-through everywhere
    /// EXCEPT when the cursor hovers directly over the top-right `LOCK` unlock pill — letting
    /// users unlock the overlay with one click right on the overlay itself!
    /// Blocks with 0 wakeups/sec on `lock_notify` whenever HUD is not locked-pinned.
    pub fn spawn_unlock_hover_watcher(self: &Arc<Self>, app: AppHandle, state: Arc<AppState>) {
        #[cfg(windows)]
        {
            let notify = self.lock_notify.clone();
            tauri::async_runtime::spawn(async move {
                let mut hover_unlocked = false;
                loop {
                    let is_locked_pinned = state
                        .config
                        .read()
                        .map(|c| {
                            c.settings.hud.mode == HudMode::Pinned && c.settings.hud.click_through
                        })
                        .unwrap_or(false);

                    if !is_locked_pinned {
                        hover_unlocked = false;
                        // True zero-CPU wait until lock/visibility state changes
                        notify.notified().await;
                        continue;
                    }

                    if let Some(win) = app.get_webview_window("hud") {
                        if let Ok(raw_hwnd) = win.hwnd() {
                            let scale = win.scale_factor().unwrap_or(1.0);
                            let over_lock_badge = unsafe {
                                let hwnd = HWND(raw_hwnd.0 as *mut std::ffi::c_void);
                                let mut pt = POINT::default();
                                let mut rect = RECT::default();
                                if GetCursorPos(&mut pt).is_ok()
                                    && GetWindowRect(hwnd, &mut rect).is_ok()
                                {
                                    // Top-right `LOCK` unlock button zone (works in both Full & Minimized HUD)
                                    let zone_left = rect.right - (104.0 * scale) as i32;
                                    let zone_right = rect.right - (4.0 * scale) as i32;
                                    let zone_top = rect.top + (2.0 * scale) as i32;
                                    let zone_bottom = rect.top + (52.0 * scale) as i32;
                                    pt.x >= zone_left
                                        && pt.x <= zone_right
                                        && pt.y >= zone_top
                                        && pt.y <= zone_bottom
                                } else {
                                    false
                                }
                            };

                            if over_lock_badge != hover_unlocked {
                                hover_unlocked = over_lock_badge;
                                // Temporarily disable click-through ONLY while hovering the LOCK button
                                Self::apply_click_through_raw(&win, !over_lock_badge);
                            }
                        }
                    }

                    tokio::time::sleep(Duration::from_millis(75)).await;
                }
            });
        }
    }
}

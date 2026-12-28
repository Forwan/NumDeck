pub mod foreground;
pub mod numpad;
pub mod raw_input;

use crate::config::schema::{KeyboardInputMode, NumpadKey, ToggleMode};
use crate::state::AppState;
use numpad::*;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex, OnceLock};
use tokio::sync::mpsc::UnboundedSender;

#[cfg(windows)]
use windows::Win32::Foundation::{CloseHandle, HANDLE, HINSTANCE, HWND, LPARAM, LRESULT, WPARAM};
#[cfg(windows)]
use windows::Win32::System::JobObjects::{
    AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation,
    SetInformationJobObject, JOBOBJECT_EXTENDED_LIMIT_INFORMATION,
    JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
};
#[cfg(windows)]
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
#[cfg(windows)]
use windows::Win32::System::Threading::{
    GetCurrentThreadId, OpenProcess, WaitForSingleObject, INFINITE, PROCESS_SYNCHRONIZE,
};
#[cfg(windows)]
use windows::Win32::UI::Accessibility::{SetWinEventHook, UnhookWinEvent, HWINEVENTHOOK};
#[cfg(windows)]
use windows::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, GetKeyState};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, DispatchMessageW, GetMessageW, PostThreadMessageW, SetWindowsHookExW,
    TranslateMessage, UnhookWindowsHookEx, EVENT_SYSTEM_FOREGROUND, HHOOK, KBDLLHOOKSTRUCT,
    LLKHF_EXTENDED, MSG, WH_KEYBOARD_LL, WINEVENT_OUTOFCONTEXT, WINEVENT_SKIPOWNPROCESS, WM_APP,
    WM_KEYDOWN, WM_KEYUP, WM_QUIT, WM_SYSKEYDOWN, WM_SYSKEYUP,
};

/// Custom thread message asking a hook thread to re-register its `WH_KEYBOARD_LL` hook.
#[cfg(windows)]
const WM_APP_REHOOK: u32 = WM_APP + 1;

#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Magic tag embedded in `dwExtraInfo` of our synthetic `SendInput` events to prevent recursion.
pub const NUMDECK_EXTRA_INFO: usize = 0x4E44_434B; // "NDCK"

/// If a key's `pressed_mask` bit stayed set longer than this (e.g. KeyUp lost during Lock PC / UAC),
/// automatically recover and treat the next KeyDown as a fresh press.
const STUCK_KEY_RECOVERY_MS: u32 = 1200;

#[derive(Debug, Clone)]
pub enum HookEvent {
    KeyDown(NumpadKey),
    KeyRepeat(NumpadKey),
    KeyUp(NumpadKey),
    DeckModeToggled { active: bool, numlock_on: bool },
    ForegroundAppChanged(String),
    KeyboardsChanged,
    KeyboardDetected(raw_input::DetectedKeyboardEvent),
    TriggerRecorded(raw_input::RecordedTriggerEvent),
}

struct HookContext {
    state: Arc<AppState>,
    tx: UnboundedSender<HookEvent>,
}

static HOOK_CTX: OnceLock<Mutex<Option<HookContext>>> = OnceLock::new();

fn ctx_slot() -> &'static Mutex<Option<HookContext>> {
    HOOK_CTX.get_or_init(|| Mutex::new(None))
}

#[cfg(windows)]
pub fn is_numlock_currently_on() -> bool {
    unsafe { (GetKeyState(VK_NUMLOCK as i32) & 1) != 0 }
}

#[cfg(not(windows))]
pub fn is_numlock_currently_on() -> bool {
    true
}

pub struct HookHandle {
    #[cfg(windows)]
    thread_id: u32,
    #[cfg(windows)]
    raw_input: Mutex<Option<raw_input::RawInputHandle>>,
    #[cfg(windows)]
    bridge_child: Mutex<Option<std::process::Child>>,
    #[cfg(windows)]
    bridge_job: Mutex<Option<isize>>,
    stopped: std::sync::atomic::AtomicBool,
}

impl HookHandle {
    /// Spawns a tiny zero-UI `--hook-bridge` helper process (bound via Windows Job Object
    /// `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE` so it can never be orphaned) that holds a
    /// pure passthrough `WH_KEYBOARD_LL` hook above `numdeck.exe`.
    ///
    /// Why: On Windows with Tauri/WebView2, when a process's own WebView2 window is in the
    /// foreground, Windows skips invoking a same-process top-of-chain `WH_KEYBOARD_LL` hook.
    /// Placing an out-of-process passthrough hook at the head of the LIFO chain ensures
    /// Windows always traverses the chain into NumDeck's `low_level_keyboard_proc` even while
    /// `NumDeck Wann` itself is focused.
    pub fn start_bridge(&self) {
        #[cfg(windows)]
        {
            use std::os::windows::io::AsRawHandle;
            use std::os::windows::process::CommandExt;

            let Ok(exe_path) = std::env::current_exe() else {
                return;
            };
            let parent_pid = std::process::id();

            let Ok(child) = std::process::Command::new(exe_path)
                .args(["--hook-bridge", &parent_pid.to_string()])
                .creation_flags(CREATE_NO_WINDOW)
                .spawn()
            else {
                return;
            };

            unsafe {
                if let Ok(job) = CreateJobObjectW(None, None) {
                    let mut info = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
                    info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                    let _ = SetInformationJobObject(
                        job,
                        JobObjectExtendedLimitInformation,
                        &info as *const _ as *const std::ffi::c_void,
                        std::mem::size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
                    );
                    let child_handle = HANDLE(child.as_raw_handle());
                    let _ = AssignProcessToJobObject(job, child_handle);
                    if let Ok(mut job_slot) = self.bridge_job.lock() {
                        *job_slot = Some(job.0 as isize);
                    }
                }
            }

            if let Ok(mut raw_slot) = self.raw_input.lock() {
                if let Some(raw) = raw_slot.take() {
                    raw.stop();
                }
            }
            if let Ok(mut slot) = self.bridge_child.lock() {
                *slot = Some(child);
            }
        }
    }

    /// Re-registers `WH_KEYBOARD_LL` on the Win32 hook thread.
    pub fn promote_to_top(&self) {
        #[cfg(windows)]
        unsafe {
            if self.thread_id != 0 {
                let _ = PostThreadMessageW(self.thread_id, WM_APP_REHOOK, WPARAM(0), LPARAM(0));
            }
        }
    }

    pub fn stop(&self) {
        if self.stopped.swap(true, Ordering::AcqRel) {
            return;
        }
        #[cfg(windows)]
        {
            if let Ok(mut raw_slot) = self.raw_input.lock() {
                if let Some(raw) = raw_slot.take() {
                    raw.stop();
                }
            }
            if let Ok(mut slot) = self.bridge_child.lock() {
                if let Some(mut child) = slot.take() {
                    let _ = child.kill();
                    let _ = child.wait();
                }
            }
            if let Ok(mut job_slot) = self.bridge_job.lock() {
                if let Some(raw_job) = job_slot.take() {
                    unsafe {
                        let _ = CloseHandle(HANDLE(raw_job as *mut std::ffi::c_void));
                    }
                }
            }
            unsafe {
                let _ = PostThreadMessageW(self.thread_id, WM_QUIT, WPARAM(0), LPARAM(0));
            }
        }
        if let Ok(mut slot) = ctx_slot().lock() {
            *slot = None;
        }
    }
}

#[cfg(windows)]
impl Drop for HookHandle {
    fn drop(&mut self) {
        self.stop();
    }
}

#[cfg(windows)]
unsafe extern "system" fn bridge_passthrough_proc(
    code: i32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    CallNextHookEx(None, code, wparam, lparam)
}

/// Entrypoint for `numdeck.exe --hook-bridge <parent_pid>`.
/// Runs a minimal Win32 message loop with a pure passthrough `WH_KEYBOARD_LL` hook (~1 MB RAM,
/// 0% CPU) and exits immediately if the parent process terminates.
#[cfg(windows)]
pub fn run_hook_bridge_process(parent_pid: u32) {
    unsafe {
        let bridge_tid = GetCurrentThreadId();
        let hinst: HINSTANCE = GetModuleHandleW(None)
            .map(HINSTANCE::from)
            .unwrap_or_default();
        let mut kb_hook: HHOOK =
            SetWindowsHookExW(WH_KEYBOARD_LL, Some(bridge_passthrough_proc), hinst, 0)
                .unwrap_or(HHOOK(std::ptr::null_mut()));

        if kb_hook.0.is_null() {
            return;
        }

        // Re-promote bridge hook once after WebView2 startup finishes in parent process,
        // then trim cold startup working-set pages so the helper stays ultra-light (~2 MB WS).
        std::thread::spawn(move || {
            for delay_ms in [500u64, 1500] {
                std::thread::sleep(std::time::Duration::from_millis(delay_ms));
                let _ = PostThreadMessageW(bridge_tid, WM_APP_REHOOK, WPARAM(0), LPARAM(0));
            }
            std::thread::sleep(std::time::Duration::from_millis(500));
            crate::perf::trim_process_working_set();
        });

        // Backup parent-process monitor (in addition to the parent's Job Object)
        if parent_pid != 0 {
            std::thread::spawn(move || {
                if let Ok(h_parent) = OpenProcess(PROCESS_SYNCHRONIZE, false, parent_pid) {
                    let _ = WaitForSingleObject(h_parent, INFINITE);
                    let _ = CloseHandle(h_parent);
                }
                if PostThreadMessageW(bridge_tid, WM_QUIT, WPARAM(0), LPARAM(0)).is_err() {
                    std::process::exit(0);
                }
            });
        }

        let mut msg = MSG::default();
        while GetMessageW(&mut msg, HWND(std::ptr::null_mut()), 0, 0).as_bool() {
            if msg.message == WM_APP_REHOOK {
                if !kb_hook.0.is_null() {
                    let _ = UnhookWindowsHookEx(kb_hook);
                }
                kb_hook =
                    SetWindowsHookExW(WH_KEYBOARD_LL, Some(bridge_passthrough_proc), hinst, 0)
                        .unwrap_or(HHOOK(std::ptr::null_mut()));
                continue;
            }
            let _ = TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }

        if !kb_hook.0.is_null() {
            let _ = UnhookWindowsHookEx(kb_hook);
        }
    }
}

#[cfg(not(windows))]
pub fn run_hook_bridge_process(_parent_pid: u32) {}

#[cfg(windows)]
pub fn start_hook(state: Arc<AppState>, tx: UnboundedSender<HookEvent>) -> HookHandle {
    let raw_handle = raw_input::start_raw_input(state.clone(), tx.clone());
    if let Ok(mut slot) = ctx_slot().lock() {
        *slot = Some(HookContext { state, tx });
    }

    let (tid_tx, tid_rx) = std::sync::mpsc::channel();
    std::thread::Builder::new()
        .name("numdeck-win32-hook".into())
        .spawn(move || unsafe {
            let tid = GetCurrentThreadId();

            let hinst: HINSTANCE = GetModuleHandleW(None)
                .map(HINSTANCE::from)
                .unwrap_or_default();
            let mut kb_hook: HHOOK =
                SetWindowsHookExW(WH_KEYBOARD_LL, Some(low_level_keyboard_proc), hinst, 0)
                    .unwrap_or(HHOOK(std::ptr::null_mut()));

            let fg_hook: HWINEVENTHOOK = SetWinEventHook(
                EVENT_SYSTEM_FOREGROUND,
                EVENT_SYSTEM_FOREGROUND,
                None,
                Some(foreground_event_proc),
                0,
                0,
                WINEVENT_OUTOFCONTEXT | WINEVENT_SKIPOWNPROCESS,
            );

            // Signal caller AFTER kb_hook is installed so start_bridge() always registers above it
            let _ = tid_tx.send(tid);

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, HWND(std::ptr::null_mut()), 0, 0).as_bool() {
                if msg.message == WM_APP_REHOOK {
                    if !kb_hook.0.is_null() {
                        let _ = UnhookWindowsHookEx(kb_hook);
                    }
                    kb_hook =
                        SetWindowsHookExW(WH_KEYBOARD_LL, Some(low_level_keyboard_proc), hinst, 0)
                            .unwrap_or(HHOOK(std::ptr::null_mut()));
                    continue;
                }
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            if !kb_hook.0.is_null() {
                let _ = UnhookWindowsHookEx(kb_hook);
            }
            if !fg_hook.0.is_null() {
                let _ = UnhookWinEvent(fg_hook);
            }
        })
        .expect("Failed to spawn Win32 keyboard hook thread");

    let thread_id = tid_rx.recv().unwrap_or(0);
    HookHandle {
        thread_id,
        raw_input: Mutex::new(Some(raw_handle)),
        bridge_child: Mutex::new(None),
        bridge_job: Mutex::new(None),
        stopped: std::sync::atomic::AtomicBool::new(false),
    }
}

#[cfg(windows)]
fn current_modifiers_mask() -> u64 {
    unsafe {
        let mut mods = 0u64;
        if (GetAsyncKeyState(VK_CONTROL as i32) as u16 & 0x8000) != 0 {
            mods |= MOD_CTRL;
        }
        if (GetAsyncKeyState(VK_MENU as i32) as u16 & 0x8000) != 0 {
            mods |= MOD_ALT;
        }
        if (GetAsyncKeyState(VK_SHIFT as i32) as u16 & 0x8000) != 0 {
            mods |= MOD_SHIFT;
        }
        if (GetAsyncKeyState(VK_LWIN as i32) as u16 & 0x8000) != 0 {
            mods |= MOD_WIN;
        }
        mods
    }
}

#[cfg(windows)]
unsafe extern "system" fn low_level_keyboard_proc(
    code: i32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if code < 0 {
        return CallNextHookEx(None, code, wparam, lparam);
    }

    let kb = &*(lparam.0 as *const KBDLLHOOKSTRUCT);

    // 1. Ignore ONLY NumDeck's own tagged synthetic SendInput events so third-party keyboard
    //    drivers (G HUB, Synapse, Fn-numpads, macro pads) and tests continue to work!
    if kb.dwExtraInfo == NUMDECK_EXTRA_INFO {
        return CallNextHookEx(None, code, wparam, lparam);
    }

    let Ok(guard) = ctx_slot().try_lock() else {
        return CallNextHookEx(None, code, wparam, lparam);
    };
    let Some(ctx) = guard.as_ref() else {
        return CallNextHookEx(None, code, wparam, lparam);
    };

    // 2. Pause interception while recording a shortcut, detecting a keyboard, or capturing a trigger key
    if ctx.state.recording_hotkey.load(Ordering::Relaxed)
        || ctx.state.detecting_keyboard.load(Ordering::Relaxed)
        || ctx.state.recording_trigger.load(Ordering::Relaxed)
    {
        return CallNextHookEx(None, code, wparam, lparam);
    }

    let msg = wparam.0 as u32;
    let is_down = msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN;
    let is_up = msg == WM_KEYUP || msg == WM_SYSKEYUP;
    if !is_down && !is_up {
        return CallNextHookEx(None, code, wparam, lparam);
    }

    let vk = kb.vkCode;
    let is_extended = (kb.flags.0 & LLKHF_EXTENDED.0) != 0;

    // 2b. Mobile-Only Mode: pause all physical keyboard shortcuts while a phone is connected
    //     so accidental Numpad / keyboard presses pass through as normal typing!
    if ctx.state.mobile_keyboard_paused.load(Ordering::Relaxed) {
        if is_up {
            if let Some(nk) = ctx.state.resolve_physical_trigger(vk, is_extended) {
                let bit = nk.bit_mask();
                let was_intercepted =
                    (ctx.state.pressed_mask.fetch_and(!bit, Ordering::AcqRel) & bit) != 0;
                if was_intercepted {
                    let _ = ctx.tx.send(HookEvent::KeyUp(nk));
                    return LRESULT(1);
                }
            }
        }
        return CallNextHookEx(None, code, wparam, lparam);
    }

    let mode = ToggleMode::from_u8(ctx.state.toggle_mode.load(Ordering::Relaxed));

    // 3. Handle Custom Toggle Hotkey mode (works in both AllKeyboards and SpecificDevice modes)
    if mode == ToggleMode::CustomHotkey {
        let packed = ctx.state.custom_hotkey_packed.load(Ordering::Relaxed);
        if let Some((req_mods, req_vk)) = unpack_custom_hotkey(packed) {
            if vk == req_vk && is_down {
                let actual_mods = current_modifiers_mask();
                if actual_mods == req_mods {
                    let prev = ctx.state.deck_active.fetch_xor(true, Ordering::AcqRel);
                    let next = !prev;
                    ctx.state.pressed_mask.store(0, Ordering::Relaxed);
                    let nl = is_numlock_currently_on();
                    ctx.state.numlock_on.store(nl, Ordering::Relaxed);
                    let _ = ctx.tx.send(HookEvent::DeckModeToggled {
                        active: next,
                        numlock_on: nl,
                    });
                    return LRESULT(1);
                }
            }
        }
    }

    // 3b. In SpecificDevice (2-keyboard isolation) mode, let WH_KEYBOARD_LL pass through
    //     so the main keyboard is never blocked and Raw Input (WM_INPUT) identifies the exact hDevice!
    let kb_mode = KeyboardInputMode::from_u8(ctx.state.keyboard_mode.load(Ordering::Relaxed));
    if kb_mode == KeyboardInputMode::SpecificDevice {
        return CallNextHookEx(None, code, wparam, lparam);
    }

    // 4. Identify if this key maps to one of the 17 Deck slots (standard Numpad or custom trigger)
    let Some(numpad_key) = ctx.state.resolve_physical_trigger(vk, is_extended) else {
        return CallNextHookEx(None, code, wparam, lparam);
    };

    // 5. Special handling for physical NumLock key when acting as Deck Mode toggle
    if numpad_key == NumpadKey::NumLock && !ctx.state.is_numlock_slot_free() {
        let nl_bit = NumpadKey::NumLock.bit_mask();
        let nl_idx = NumpadKey::NumLock.bit_index() as usize;
        if is_down {
            let prev_time = ctx.state.last_key_time[nl_idx].swap(kb.time, Ordering::Relaxed);
            let was_down =
                (ctx.state.pressed_mask.fetch_or(nl_bit, Ordering::AcqRel) & nl_bit) != 0;
            let stale_stuck = was_down && kb.time.wrapping_sub(prev_time) > STUCK_KEY_RECOVERY_MS;
            if !was_down || stale_stuck {
                // On WM_KEYDOWN, Windows reports the pre-press NumLock toggle state,
                // so `!is_numlock_currently_on()` is the exact post-press hardware state.
                let upcoming_nl = !is_numlock_currently_on();
                ctx.state.manual_deck_override.store(false, Ordering::Relaxed);
                ctx.state.numlock_on.store(upcoming_nl, Ordering::Relaxed);
                let active = match mode {
                    ToggleMode::NumLockOff => !upcoming_nl,
                    ToggleMode::NumLockOn => upcoming_nl,
                    ToggleMode::CustomHotkey | ToggleMode::AlwaysOn => {
                        ctx.state.deck_active.load(Ordering::Relaxed)
                    }
                };
                ctx.state.deck_active.store(active, Ordering::Relaxed);
                // Clear any other stale key bits when switching Deck Mode
                ctx.state.pressed_mask.store(nl_bit, Ordering::Relaxed);
                let _ = ctx.tx.send(HookEvent::KeyDown(NumpadKey::NumLock));
                let _ = ctx.tx.send(HookEvent::DeckModeToggled {
                    active,
                    numlock_on: upcoming_nl,
                });
            }
        } else {
            ctx.state.pressed_mask.fetch_and(!nl_bit, Ordering::AcqRel);
            // Re-verify actual post-press NumLock state on KeyUp
            let actual_nl = is_numlock_currently_on();
            let active = match mode {
                ToggleMode::NumLockOff => !actual_nl,
                ToggleMode::NumLockOn => actual_nl,
                ToggleMode::CustomHotkey | ToggleMode::AlwaysOn => {
                    ctx.state.deck_active.load(Ordering::Relaxed)
                }
            };
            let prev_active = ctx.state.deck_active.swap(active, Ordering::AcqRel);
            let prev_nl = ctx.state.numlock_on.swap(actual_nl, Ordering::AcqRel);
            let _ = ctx.tx.send(HookEvent::KeyUp(NumpadKey::NumLock));
            if prev_active != active || prev_nl != actual_nl {
                let _ = ctx.tx.send(HookEvent::DeckModeToggled {
                    active,
                    numlock_on: actual_nl,
                });
            }
        }
        return CallNextHookEx(None, code, wparam, lparam);
    }

    let bit = numpad_key.bit_mask();
    let idx = numpad_key.bit_index() as usize;

    // 6. Always consume matching KeyUp if we intercepted the KeyDown (prevents stuck keys)
    if is_up {
        let was_intercepted = (ctx.state.pressed_mask.fetch_and(!bit, Ordering::AcqRel) & bit) != 0;
        if was_intercepted {
            let _ = ctx.tx.send(HookEvent::KeyUp(numpad_key));
            return LRESULT(1);
        }
        return CallNextHookEx(None, code, wparam, lparam);
    }

    // 7. Self-heal NumLock sync (ONLY in NumLock toggle modes when not manually overridden)
    if matches!(mode, ToggleMode::NumLockOff | ToggleMode::NumLockOn)
        && !ctx.state.manual_deck_override.load(Ordering::Relaxed)
        && map_vk_to_numpad(vk, is_extended).is_some()
    {
        let shift_down = (GetAsyncKeyState(VK_SHIFT as i32) as u16 & 0x8000) != 0;
        let hw_nl = if !shift_down {
            infer_numlock_from_vk(vk, is_extended).unwrap_or_else(is_numlock_currently_on)
        } else {
            is_numlock_currently_on()
        };
        let expected_active = match mode {
            ToggleMode::NumLockOff => !hw_nl,
            ToggleMode::NumLockOn => hw_nl,
            ToggleMode::CustomHotkey | ToggleMode::AlwaysOn => true,
        };
        let prev_nl = ctx.state.numlock_on.swap(hw_nl, Ordering::AcqRel);
        let prev_active = ctx.state.deck_active.swap(expected_active, Ordering::AcqRel);
        if prev_nl != hw_nl || prev_active != expected_active {
            let _ = ctx.tx.send(HookEvent::DeckModeToggled {
                active: expected_active,
                numlock_on: hw_nl,
            });
        }
    }

    if !ctx.state.deck_active.load(Ordering::Relaxed) {
        return CallNextHookEx(None, code, wparam, lparam);
    }

    let suppress_unbound = ctx.state.suppress_unbound.load(Ordering::Relaxed);
    let is_bound = (ctx.state.bound_mask.load(Ordering::Relaxed) & bit) != 0;
    if !is_bound && !suppress_unbound {
        return CallNextHookEx(None, code, wparam, lparam);
    }

    // Suppress physical key and dispatch action event asynchronously (with stuck-key recovery)!
    let prev_time = ctx.state.last_key_time[idx].swap(kb.time, Ordering::Relaxed);
    let already_down = (ctx.state.pressed_mask.fetch_or(bit, Ordering::AcqRel) & bit) != 0;
    let recovered = already_down && kb.time.wrapping_sub(prev_time) > STUCK_KEY_RECOVERY_MS;
    if already_down && !recovered {
        let _ = ctx.tx.send(HookEvent::KeyRepeat(numpad_key));
    } else {
        let _ = ctx.tx.send(HookEvent::KeyDown(numpad_key));
    }

    LRESULT(1)
}

#[cfg(windows)]
unsafe extern "system" fn foreground_event_proc(
    _hook: HWINEVENTHOOK,
    _event: u32,
    hwnd: HWND,
    _id_object: i32,
    _id_child: i32,
    _event_thread: u32,
    _event_time: u32,
) {
    let Ok(guard) = ctx_slot().try_lock() else {
        return;
    };
    let Some(ctx) = guard.as_ref() else {
        return;
    };
    if let Some(exe) = foreground::query_exe_name_for_hwnd(hwnd) {
        let _ = ctx.tx.send(HookEvent::ForegroundAppChanged(exe));
    }
}

#[cfg(all(test, windows))]
mod live_tests {
    use super::*;
    use crate::actions::input::set_physical_numlock;
    use crate::config::default_starter_config;
    use std::time::Duration;
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYEVENTF_EXTENDEDKEY,
        KEYEVENTF_KEYUP, KEYEVENTF_SCANCODE, VIRTUAL_KEY,
    };

    fn send_scan_key(scan: u16, extended: bool) {
        let mut down_flags = KEYEVENTF_SCANCODE;
        if extended {
            down_flags |= KEYEVENTF_EXTENDEDKEY;
        }
        let up_flags = down_flags | KEYEVENTF_KEYUP;
        let down = INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VIRTUAL_KEY(0),
                    wScan: scan,
                    dwFlags: down_flags,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        let up = INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VIRTUAL_KEY(0),
                    wScan: scan,
                    dwFlags: up_flags,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        unsafe {
            SendInput(&[down], std::mem::size_of::<INPUT>() as i32);
            std::thread::sleep(Duration::from_millis(20));
            SendInput(&[up], std::mem::size_of::<INPUT>() as i32);
            std::thread::sleep(Duration::from_millis(45));
        }
    }

    fn send_vk_user(vk: u16, scan: u16, extended: bool) {
        let down_flags = if extended {
            KEYEVENTF_EXTENDEDKEY
        } else {
            Default::default()
        };
        let up_flags = down_flags | KEYEVENTF_KEYUP;
        let down = INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VIRTUAL_KEY(vk),
                    wScan: scan,
                    dwFlags: down_flags,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        let up = INPUT {
            r#type: INPUT_KEYBOARD,
            Anonymous: INPUT_0 {
                ki: KEYBDINPUT {
                    wVk: VIRTUAL_KEY(vk),
                    wScan: scan,
                    dwFlags: up_flags,
                    time: 0,
                    dwExtraInfo: 0,
                },
            },
        };
        unsafe {
            SendInput(&[down], std::mem::size_of::<INPUT>() as i32);
            std::thread::sleep(Duration::from_millis(20));
            SendInput(&[up], std::mem::size_of::<INPUT>() as i32);
            std::thread::sleep(Duration::from_millis(60));
        }
    }

    #[test]
    fn live_win32_hook_toggle_on_off_and_dispatch() {
        let original_nl = is_numlock_currently_on();

        // Start with NumLock OFF (so NumLockOff mode starts ACTIVE)
        let nl_after = set_physical_numlock(false);
        assert!(!nl_after, "NumLock should be OFF at test start");

        let cfg = default_starter_config();
        let state = Arc::new(AppState::new(cfg, false));
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
        let handle = start_hook(state.clone(), tx);
        std::thread::sleep(Duration::from_millis(120));

        // 1. Deck is ON -> Numpad 8 (scan 0x48) & Numpad + (scan 0x4E) MUST fire KeyDown!
        send_scan_key(0x48, false); // Numpad 8
        send_scan_key(0x4E, false); // Numpad +
        let mut drained = Vec::new();
        while let Ok(ev) = rx.try_recv() {
            drained.push(ev);
        }
        assert!(
            drained.iter().any(|e| matches!(e, HookEvent::KeyDown(NumpadKey::Num8))),
            "Expected KeyDown(Num8) when Deck ON, got: {:?}",
            drained
        );
        assert!(
            drained.iter().any(|e| matches!(e, HookEvent::KeyDown(NumpadKey::Add))),
            "Expected KeyDown(Add) when Deck ON, got: {:?}",
            drained
        );

        // 2. Press physical NumLock -> Deck MUST turn OFF!
        send_vk_user(VK_NUMLOCK as u16, 0x45, true);
        let mut off_events = Vec::new();
        while let Ok(ev) = rx.try_recv() {
            off_events.push(ev);
        }
        assert!(
            !state.deck_active.load(Ordering::Relaxed),
            "Deck should be OFF after pressing NumLock (events: {:?})",
            off_events
        );

        // 3. While Deck is OFF -> Numpad + (scan 0x4E) MUST NOT fire Deck KeyDown!
        send_scan_key(0x4E, false);
        let mut while_off = Vec::new();
        while let Ok(ev) = rx.try_recv() {
            while_off.push(ev);
        }
        assert!(
            !while_off.iter().any(|e| matches!(e, HookEvent::KeyDown(NumpadKey::Add))),
            "Numpad + must NOT fire when Deck is OFF, got: {:?}",
            while_off
        );

        // 4. Press physical NumLock again -> Deck MUST turn ON and keys MUST work immediately!
        send_vk_user(VK_NUMLOCK as u16, 0x45, true);
        while rx.try_recv().is_ok() {}
        assert!(
            state.deck_active.load(Ordering::Relaxed),
            "Deck should be ON again after second NumLock press"
        );

        send_scan_key(0x48, false); // Numpad 8
        let mut after_on = Vec::new();
        while let Ok(ev) = rx.try_recv() {
            after_on.push(ev);
        }
        assert!(
            after_on.iter().any(|e| matches!(e, HookEvent::KeyDown(NumpadKey::Num8))),
            "Expected KeyDown(Num8) right after turning Deck ON, got: {:?}",
            after_on
        );

        // 5. Turn OFF then ON via software `set_physical_numlock` -> keys MUST work immediately!
        let nl1 = set_physical_numlock(true);
        state.numlock_on.store(nl1, Ordering::Relaxed);
        state.deck_active.store(!nl1, Ordering::Relaxed);
        assert!(!state.deck_active.load(Ordering::Relaxed));

        let nl2 = set_physical_numlock(false);
        state.numlock_on.store(nl2, Ordering::Relaxed);
        state.deck_active.store(!nl2, Ordering::Relaxed);
        assert!(state.deck_active.load(Ordering::Relaxed));

        while rx.try_recv().is_ok() {}
        send_scan_key(0x48, false);
        let mut after_sw_on = Vec::new();
        while let Ok(ev) = rx.try_recv() {
            after_sw_on.push(ev);
        }
        assert!(
            after_sw_on.iter().any(|e| matches!(e, HookEvent::KeyDown(NumpadKey::Num8))),
            "Expected KeyDown(Num8) after software toggle ON, got: {:?}",
            after_sw_on
        );

        // 6. Re-promote WH_KEYBOARD_LL to top of LIFO chain -> keys MUST still dispatch cleanly!
        handle.promote_to_top();
        std::thread::sleep(Duration::from_millis(60));
        while rx.try_recv().is_ok() {}
        send_scan_key(0x4E, false); // Numpad +
        let mut after_promote = Vec::new();
        while let Ok(ev) = rx.try_recv() {
            after_promote.push(ev);
        }
        assert!(
            after_promote
                .iter()
                .any(|e| matches!(e, HookEvent::KeyDown(NumpadKey::Add))),
            "Expected KeyDown(Add) right after promote_to_top(), got: {:?}",
            after_promote
        );

        handle.stop();
        let _ = set_physical_numlock(original_nl);
    }
}

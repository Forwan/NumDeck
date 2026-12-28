use crate::config::schema::{CustomTriggerKey, KeyboardInputMode, NumpadKey, ToggleMode};
use crate::hook::numpad::{vk_to_short_label, VK_NUMLOCK};
use crate::hook::{is_numlock_currently_on, HookEvent};
use crate::state::AppState;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::atomic::Ordering;
use std::sync::{Arc, Mutex, OnceLock};
use tokio::sync::mpsc::UnboundedSender;

#[cfg(windows)]
use windows::core::{w, PCWSTR};
#[cfg(windows)]
use windows::Win32::Foundation::{CloseHandle, HANDLE, HINSTANCE, HWND, LPARAM, LRESULT, WPARAM};
#[cfg(windows)]
use windows::Win32::Storage::FileSystem::{
    CreateFileW, FILE_FLAGS_AND_ATTRIBUTES, FILE_SHARE_READ, FILE_SHARE_WRITE, OPEN_EXISTING,
};
#[cfg(windows)]
use windows::Win32::System::LibraryLoader::GetModuleHandleW;
#[cfg(windows)]
use windows::Win32::System::Threading::GetCurrentThreadId;
#[cfg(windows)]
use windows::Win32::UI::Input::{
    GetRawInputData, GetRawInputDeviceInfoW, GetRawInputDeviceList, RegisterRawInputDevices,
    HRAWINPUT, RAWINPUT, RAWINPUTDEVICE, RAWINPUTDEVICELIST, RAWINPUTHEADER, RIDEV_DEVNOTIFY,
    RIDEV_INPUTSINK, RIDI_DEVICEINFO, RIDI_DEVICENAME, RID_DEVICE_INFO, RID_INPUT,
    RIM_TYPEKEYBOARD,
};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{
    CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, GetMessageW,
    PostThreadMessageW, RegisterClassW, TranslateMessage, HWND_MESSAGE, MSG, RI_KEY_BREAK,
    RI_KEY_E0, WINDOW_EX_STYLE, WINDOW_STYLE, WM_INPUT, WM_INPUT_DEVICE_CHANGE, WM_QUIT, WNDCLASSW,
};

#[cfg(windows)]
#[link(name = "hid")]
extern "system" {
    fn HidD_GetManufacturerString(
        hid_device_object: HANDLE,
        buffer: *mut u16,
        buffer_length: u32,
    ) -> u8;
    fn HidD_GetProductString(
        hid_device_object: HANDLE,
        buffer: *mut u16,
        buffer_length: u32,
    ) -> u8;
}

const STUCK_KEY_RECOVERY_MS: u32 = 1200;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectedKeyboard {
    pub device_id: String,
    pub vid_pid: Option<String>,
    pub interface_tag: Option<String>,
    pub name: String,
    pub key_count: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct DetectedKeyboardEvent {
    pub device_id: String,
    pub vid_pid: Option<String>,
    pub name: String,
    pub key_label: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct RecordedTriggerEvent {
    pub trigger: CustomTriggerKey,
    pub device_id: Option<String>,
    pub device_name: Option<String>,
}

/// Extracts `VID_xxxx&PID_xxxx` from a Windows HID device path if present.
pub fn extract_vid_pid(device_path: &str) -> Option<String> {
    let upper = device_path.to_ascii_uppercase();
    let vid_pos = upper.find("VID_")?;
    let rest = &upper[vid_pos..];
    let pid_pos = rest.find("&PID_")?;
    let end = (pid_pos + 9).min(rest.len());
    let candidate = &rest[..end];
    if candidate.len() >= 17 {
        Some(candidate.to_string())
    } else {
        None
    }
}

/// Extracts the USB interface suffix (e.g. `MI_00`, `MI_01`) if present.
pub fn extract_interface_tag(device_path: &str) -> Option<String> {
    let upper = device_path.to_ascii_uppercase();
    let pos = upper.find("&MI_")?;
    let rest = &upper[pos + 1..];
    let end = rest
        .find(|c: char| c == '#' || c == '&')
        .unwrap_or(rest.len());
    let tag = &rest[..end];
    if tag.len() >= 4 {
        Some(tag.to_string())
    } else {
        None
    }
}

pub fn normalize_device_id(path: &str) -> String {
    path.trim().to_ascii_lowercase()
}

#[cfg(windows)]
fn query_hid_friendly_strings(device_path: &str) -> (Option<String>, Option<String>) {
    let wide: Vec<u16> = device_path
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        // dwDesiredAccess = 0 (metadata query only) succeeds even on exclusively opened HID keyboards!
        let Ok(handle) = CreateFileW(
            PCWSTR(wide.as_ptr()),
            0,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            None,
            OPEN_EXISTING,
            FILE_FLAGS_AND_ATTRIBUTES(0),
            None,
        ) else {
            return (None, None);
        };
        if handle.is_invalid() {
            return (None, None);
        }

        let mut mfg_buf = [0u16; 128];
        let mut prod_buf = [0u16; 128];

        let mfg = if HidD_GetManufacturerString(
            handle,
            mfg_buf.as_mut_ptr(),
            (mfg_buf.len() * 2) as u32,
        ) != 0
        {
            let len = mfg_buf.iter().position(|&c| c == 0).unwrap_or(mfg_buf.len());
            let s = String::from_utf16_lossy(&mfg_buf[..len]).trim().to_string();
            if s.is_empty() {
                None
            } else {
                Some(s)
            }
        } else {
            None
        };

        let prod = if HidD_GetProductString(
            handle,
            prod_buf.as_mut_ptr(),
            (prod_buf.len() * 2) as u32,
        ) != 0
        {
            let len = prod_buf
                .iter()
                .position(|&c| c == 0)
                .unwrap_or(prod_buf.len());
            let s = String::from_utf16_lossy(&prod_buf[..len])
                .trim()
                .to_string();
            if s.is_empty() {
                None
            } else {
                Some(s)
            }
        } else {
            None
        };

        let _ = CloseHandle(handle);
        (mfg, prod)
    }
}

#[cfg(windows)]
fn build_friendly_name(
    device_path: &str,
    vid_pid: Option<&str>,
    interface_tag: Option<&str>,
) -> String {
    let (mfg, prod) = query_hid_friendly_strings(device_path);
    let base = match (mfg, prod) {
        (Some(m), Some(p)) => {
            if p.to_ascii_lowercase().contains(&m.to_ascii_lowercase()) {
                p
            } else {
                format!("{m} {p}")
            }
        }
        (None, Some(p)) => p,
        (Some(m), None) => format!("{m} Keyboard"),
        (None, None) => {
            let upper = device_path.to_ascii_uppercase();
            if upper.contains("ACPI") || upper.contains("PS2") || upper.contains("I8042") {
                "Keyboard Internal (PS/2 / Laptop)".to_string()
            } else if upper.contains("BTHLE") || upper.contains("BLUETOOTH") {
                "Keyboard Bluetooth".to_string()
            } else if let Some(vp) = vid_pid {
                format!("USB Keyboard ({vp})")
            } else {
                "HID Keyboard Device".to_string()
            }
        }
    };

    if let Some(mi) = interface_tag {
        format!("{base} [{mi}]")
    } else {
        base
    }
}

#[cfg(windows)]
fn query_device_entry(hdevice: HANDLE) -> Option<ConnectedKeyboard> {
    unsafe {
        let mut name_len: u32 = 0;
        let _ = GetRawInputDeviceInfoW(hdevice, RIDI_DEVICENAME, None, &mut name_len);
        if name_len == 0 {
            return None;
        }
        let mut name_buf = vec![0u16; name_len as usize + 2];
        let written = GetRawInputDeviceInfoW(
            hdevice,
            RIDI_DEVICENAME,
            Some(name_buf.as_mut_ptr() as *mut std::ffi::c_void),
            &mut name_len,
        );
        if written == u32::MAX {
            return None;
        }
        let nul_pos = name_buf
            .iter()
            .position(|&c| c == 0)
            .unwrap_or(name_buf.len());
        let raw_path = String::from_utf16_lossy(&name_buf[..nul_pos]);
        if raw_path.is_empty() {
            return None;
        }
        // Skip Windows Remote Desktop / Terminal Services virtual keyboards
        if raw_path.to_ascii_uppercase().contains("ROOT#RDP_KBD") {
            return None;
        }

        let mut info = RID_DEVICE_INFO {
            cbSize: std::mem::size_of::<RID_DEVICE_INFO>() as u32,
            ..Default::default()
        };
        let mut info_size = std::mem::size_of::<RID_DEVICE_INFO>() as u32;
        let info_ok = GetRawInputDeviceInfoW(
            hdevice,
            RIDI_DEVICEINFO,
            Some(&mut info as *mut _ as *mut std::ffi::c_void),
            &mut info_size,
        );
        let key_count = if info_ok != u32::MAX {
            info.Anonymous.keyboard.dwNumberOfKeysTotal
        } else {
            0
        };

        let vid_pid = extract_vid_pid(&raw_path);
        let interface_tag = extract_interface_tag(&raw_path);
        let name = build_friendly_name(&raw_path, vid_pid.as_deref(), interface_tag.as_deref());

        Some(ConnectedKeyboard {
            device_id: normalize_device_id(&raw_path),
            vid_pid,
            interface_tag,
            name,
            key_count,
        })
    }
}

/// Enumerates all currently connected physical HID/PS2/Bluetooth keyboards on Windows.
#[cfg(windows)]
pub fn list_connected_keyboards() -> Vec<ConnectedKeyboard> {
    let mut results = Vec::new();
    unsafe {
        let mut count: u32 = 0;
        let elem_size = std::mem::size_of::<RAWINPUTDEVICELIST>() as u32;
        let _ = GetRawInputDeviceList(None, &mut count, elem_size);
        if count == 0 {
            return results;
        }
        let mut list = vec![RAWINPUTDEVICELIST::default(); count as usize];
        let actual = GetRawInputDeviceList(Some(list.as_mut_ptr()), &mut count, elem_size);
        if actual == u32::MAX {
            return results;
        }
        for dev in list.into_iter().take(actual as usize) {
            if dev.dwType != RIM_TYPEKEYBOARD {
                continue;
            }
            if let Some(kb) = query_device_entry(dev.hDevice) {
                results.push(kb);
            }
        }
    }
    results.sort_by(|a, b| a.name.cmp(&b.name).then(a.device_id.cmp(&b.device_id)));
    results
}

#[cfg(not(windows))]
pub fn list_connected_keyboards() -> Vec<ConnectedKeyboard> {
    Vec::new()
}

struct RawContext {
    state: Arc<AppState>,
    tx: UnboundedSender<HookEvent>,
    devices: Mutex<HashMap<isize, ConnectedKeyboard>>,
    last_raw_tick: [std::sync::atomic::AtomicU32; 17],
}

static RAW_CTX: OnceLock<Mutex<Option<Arc<RawContext>>>> = OnceLock::new();

fn raw_ctx_slot() -> &'static Mutex<Option<Arc<RawContext>>> {
    RAW_CTX.get_or_init(|| Mutex::new(None))
}

#[cfg(windows)]
fn refresh_device_cache(ctx: &RawContext) {
    let mut map = HashMap::new();
    unsafe {
        let mut count: u32 = 0;
        let elem_size = std::mem::size_of::<RAWINPUTDEVICELIST>() as u32;
        let _ = GetRawInputDeviceList(None, &mut count, elem_size);
        if count > 0 {
            let mut list = vec![RAWINPUTDEVICELIST::default(); count as usize];
            let actual = GetRawInputDeviceList(Some(list.as_mut_ptr()), &mut count, elem_size);
            if actual != u32::MAX {
                for dev in list.into_iter().take(actual as usize) {
                    if dev.dwType != RIM_TYPEKEYBOARD {
                        continue;
                    }
                    if let Some(kb) = query_device_entry(dev.hDevice) {
                        map.insert(dev.hDevice.0 as isize, kb);
                    }
                }
            }
        }
    }
    if let Ok(mut guard) = ctx.devices.lock() {
        *guard = map;
    }
}

/// Pure matching helper: determines whether an incoming keyboard matches the user's selected
/// target device (`exact device_id`, or `vid_pid` fallback when exact path isn't connected).
pub fn device_matches_target(
    kb: &ConnectedKeyboard,
    target_device_id: Option<&str>,
    target_vid_pid: Option<&str>,
    exact_target_connected: bool,
) -> bool {
    if let Some(target_id) = target_device_id {
        if kb.device_id.eq_ignore_ascii_case(target_id) {
            return true;
        }
        if exact_target_connected {
            return false;
        }
    }
    if let (Some(target_vp), Some(kb_vp)) = (target_vid_pid, kb.vid_pid.as_deref()) {
        return kb_vp.eq_ignore_ascii_case(target_vp);
    }
    false
}

pub struct RawInputHandle {
    #[cfg(windows)]
    thread_id: u32,
}

impl RawInputHandle {
    pub fn stop(&self) {
        #[cfg(windows)]
        unsafe {
            if self.thread_id != 0 {
                let _ = PostThreadMessageW(self.thread_id, WM_QUIT, WPARAM(0), LPARAM(0));
            }
        }
        if let Ok(mut slot) = raw_ctx_slot().lock() {
            *slot = None;
        }
    }
}

#[cfg(windows)]
pub fn start_raw_input(state: Arc<AppState>, tx: UnboundedSender<HookEvent>) -> RawInputHandle {
    let ctx = Arc::new(RawContext {
        state,
        tx,
        devices: Mutex::new(HashMap::new()),
        last_raw_tick: std::array::from_fn(|_| std::sync::atomic::AtomicU32::new(0)),
    });
    refresh_device_cache(&ctx);

    if let Ok(mut slot) = raw_ctx_slot().lock() {
        *slot = Some(ctx);
    }

    let (tid_tx, tid_rx) = std::sync::mpsc::channel();
    std::thread::Builder::new()
        .name("numdeck-raw-input".into())
        .spawn(move || unsafe {
            let tid = GetCurrentThreadId();
            let hinst: HINSTANCE = GetModuleHandleW(None)
                .map(HINSTANCE::from)
                .unwrap_or_default();

            let class_name = w!("NumDeckRawInputSinkWnd");
            let wc = WNDCLASSW {
                lpfnWndProc: Some(raw_input_wnd_proc),
                hInstance: hinst,
                lpszClassName: class_name,
                ..Default::default()
            };
            let _ = RegisterClassW(&wc);

            let hwnd = CreateWindowExW(
                WINDOW_EX_STYLE(0),
                class_name,
                w!(""),
                WINDOW_STYLE(0),
                0,
                0,
                0,
                0,
                HWND_MESSAGE,
                None,
                hinst,
                None,
            )
            .unwrap_or(HWND(std::ptr::null_mut()));

            if !hwnd.0.is_null() {
                let devices = [RAWINPUTDEVICE {
                    usUsagePage: 0x01, // Generic Desktop Controls
                    usUsage: 0x06,     // Keyboard
                    dwFlags: RIDEV_INPUTSINK | RIDEV_DEVNOTIFY,
                    hwndTarget: hwnd,
                }];
                let _ = RegisterRawInputDevices(
                    &devices,
                    std::mem::size_of::<RAWINPUTDEVICE>() as u32,
                );
            }

            let _ = tid_tx.send(tid);

            let mut msg = MSG::default();
            while GetMessageW(&mut msg, HWND(std::ptr::null_mut()), 0, 0).as_bool() {
                let _ = TranslateMessage(&msg);
                DispatchMessageW(&msg);
            }

            if !hwnd.0.is_null() {
                let _ = DestroyWindow(hwnd);
            }
        })
        .expect("Failed to spawn Win32 Raw Input thread");

    let thread_id = tid_rx.recv().unwrap_or(0);
    RawInputHandle { thread_id }
}

#[cfg(not(windows))]
pub fn start_raw_input(_state: Arc<AppState>, _tx: UnboundedSender<HookEvent>) -> RawInputHandle {
    RawInputHandle {}
}

#[cfg(windows)]
unsafe extern "system" fn raw_input_wnd_proc(
    hwnd: HWND,
    msg: u32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if msg == WM_INPUT_DEVICE_CHANGE {
        if let Ok(slot) = raw_ctx_slot().lock() {
            if let Some(ctx) = slot.as_ref() {
                refresh_device_cache(ctx);
                let _ = ctx.tx.send(HookEvent::KeyboardsChanged);
            }
        }
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    if msg != WM_INPUT {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    let ctx = {
        let Ok(slot) = raw_ctx_slot().lock() else {
            return DefWindowProcW(hwnd, msg, wparam, lparam);
        };
        let Some(c) = slot.as_ref().cloned() else {
            return DefWindowProcW(hwnd, msg, wparam, lparam);
        };
        c
    };

    let mut size: u32 = 0;
    let hdr_size = std::mem::size_of::<RAWINPUTHEADER>() as u32;
    let _ = GetRawInputData(HRAWINPUT(lparam.0 as *mut _), RID_INPUT, None, &mut size, hdr_size);
    if size == 0 || size > 256 {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    let mut buf = [0u8; 256];
    let read = GetRawInputData(
        HRAWINPUT(lparam.0 as *mut _),
        RID_INPUT,
        Some(buf.as_mut_ptr() as *mut std::ffi::c_void),
        &mut size,
        hdr_size,
    );
    if read == u32::MAX || (read as usize) < std::mem::size_of::<RAWINPUTHEADER>() {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    let raw = &*(buf.as_ptr() as *const RAWINPUT);
    if raw.header.dwType != RIM_TYPEKEYBOARD.0 {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    // Ignore synthetic SendInput events (hDevice == 0)
    let hdev = raw.header.hDevice;
    if hdev.0.is_null() {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    let kb_data = raw.data.keyboard;
    let vk = kb_data.VKey as u32;
    // Ignore Windows' fake overrun/shift prefix packets (0xFF)
    if vk == 0 || vk == 0xFF {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    let flags = kb_data.Flags as u32;
    let is_up = (flags & RI_KEY_BREAK) != 0;
    let is_down = !is_up;
    let is_extended = (flags & RI_KEY_E0) != 0;
    let scan = kb_data.MakeCode as u32;

    // Resolve keyboard metadata from cache (or query on demand for hot-plugged device)
    let kb_info = {
        let existing = ctx
            .devices
            .lock()
            .ok()
            .and_then(|m| m.get(&(hdev.0 as isize)).cloned());
        if let Some(info) = existing {
            Some(info)
        } else if let Some(info) = query_device_entry(hdev) {
            if let Ok(mut m) = ctx.devices.lock() {
                m.insert(hdev.0 as isize, info.clone());
            }
            Some(info)
        } else {
            None
        }
    };

    // 1. One-click "Detect Target Keyboard" capture mode
    if is_down && ctx.state.detecting_keyboard.load(Ordering::Relaxed) {
        if let Some(info) = kb_info {
            ctx.state.detecting_keyboard.store(false, Ordering::Release);
            let _ = ctx.tx.send(HookEvent::KeyboardDetected(DetectedKeyboardEvent {
                device_id: info.device_id,
                vid_pid: info.vid_pid,
                name: info.name,
                key_label: vk_to_short_label(vk, is_extended),
            }));
        }
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    // 2. One-click "Record Custom Physical Trigger Key" capture mode
    if is_down && ctx.state.recording_trigger.load(Ordering::Relaxed) {
        ctx.state.recording_trigger.store(false, Ordering::Release);
        let trigger = CustomTriggerKey {
            vk,
            scan,
            extended: is_extended,
            label: vk_to_short_label(vk, is_extended),
        };
        let _ = ctx.tx.send(HookEvent::TriggerRecorded(RecordedTriggerEvent {
            trigger,
            device_id: kb_info.as_ref().map(|i| i.device_id.clone()),
            device_name: kb_info.as_ref().map(|i| i.name.clone()),
        }));
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    // 3. Dedicated Keyboard (Multi-Keyboard) execution via Raw Input
    let kb_mode = KeyboardInputMode::from_u8(ctx.state.keyboard_mode.load(Ordering::Relaxed));
    if kb_mode != KeyboardInputMode::SpecificDevice {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    if ctx.state.recording_hotkey.load(Ordering::Relaxed) {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    // Mobile-Only Mode: pause dedicated 2nd-keyboard shortcuts while a phone is connected
    if ctx.state.mobile_keyboard_paused.load(Ordering::Relaxed) {
        if is_up {
            if let Some(nk) = ctx.state.resolve_physical_trigger(vk, is_extended) {
                let bit = nk.bit_mask();
                let was_down =
                    (ctx.state.pressed_mask.fetch_and(!bit, Ordering::AcqRel) & bit) != 0;
                if was_down {
                    let _ = ctx.tx.send(HookEvent::KeyUp(nk));
                }
            }
        }
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    let Some(info) = kb_info else {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    };

    // Check if this physical keyboard matches the user's chosen target keyboard
    let matched = {
        let Ok(filter) = ctx.state.target_device_filter.read() else {
            return DefWindowProcW(hwnd, msg, wparam, lparam);
        };
        if filter.device_id.is_none() && filter.vid_pid.is_none() {
            false
        } else {
            let exact_connected = filter
                .device_id
                .as_deref()
                .map(|tid| {
                    ctx.devices
                        .lock()
                        .ok()
                        .map(|m| m.values().any(|k| k.device_id.eq_ignore_ascii_case(tid)))
                        .unwrap_or(false)
                })
                .unwrap_or(false);
            device_matches_target(
                &info,
                filter.device_id.as_deref(),
                filter.vid_pid.as_deref(),
                exact_connected,
            )
        }
    };

    if !matched {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    // Resolve which of the 17 Deck slots this physical key maps to
    let Some(slot_key) = ctx.state.resolve_physical_trigger(vk, is_extended) else {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    };

    let ignore_nl = ctx.state.dedicated_ignore_numlock.load(Ordering::Relaxed);
    let mode = ToggleMode::from_u8(ctx.state.toggle_mode.load(Ordering::Relaxed));
    let numlock_is_toggle = !ignore_nl
        && slot_key == NumpadKey::NumLock
        && !matches!(mode, ToggleMode::CustomHotkey | ToggleMode::AlwaysOn)
        && !ctx.state.is_numlock_slot_free();

    if numlock_is_toggle && vk == VK_NUMLOCK {
        let nl_bit = NumpadKey::NumLock.bit_mask();
        if is_down {
            let was_down =
                (ctx.state.pressed_mask.fetch_or(nl_bit, Ordering::AcqRel) & nl_bit) != 0;
            if !was_down {
                let actual_nl = is_numlock_currently_on();
                ctx.state.manual_deck_override.store(false, Ordering::Relaxed);
                ctx.state.numlock_on.store(actual_nl, Ordering::Relaxed);
                let active = match mode {
                    ToggleMode::NumLockOff => !actual_nl,
                    ToggleMode::NumLockOn => actual_nl,
                    ToggleMode::CustomHotkey | ToggleMode::AlwaysOn => true,
                };
                ctx.state.deck_active.store(active, Ordering::Relaxed);
                let _ = ctx.tx.send(HookEvent::KeyDown(NumpadKey::NumLock));
                let _ = ctx.tx.send(HookEvent::DeckModeToggled {
                    active,
                    numlock_on: actual_nl,
                });
            }
        } else {
            ctx.state.pressed_mask.fetch_and(!nl_bit, Ordering::AcqRel);
            let _ = ctx.tx.send(HookEvent::KeyUp(NumpadKey::NumLock));
        }
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    let bit = slot_key.bit_mask();
    let idx = slot_key.bit_index() as usize;

    if is_up {
        let was_down = (ctx.state.pressed_mask.fetch_and(!bit, Ordering::AcqRel) & bit) != 0;
        if was_down {
            let _ = ctx.tx.send(HookEvent::KeyUp(slot_key));
        }
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    if !ctx.state.deck_active.load(Ordering::Relaxed) {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    let is_bound = (ctx.state.bound_mask.load(Ordering::Relaxed) & bit) != 0;
    if !is_bound {
        return DefWindowProcW(hwnd, msg, wparam, lparam);
    }

    let now_ms = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| (d.as_millis() & 0xFFFF_FFFF) as u32)
        .unwrap_or(0);
    let prev_ms = ctx.last_raw_tick[idx].swap(now_ms, Ordering::Relaxed);
    let already_down = (ctx.state.pressed_mask.fetch_or(bit, Ordering::AcqRel) & bit) != 0;
    let recovered = already_down && now_ms.wrapping_sub(prev_ms) > STUCK_KEY_RECOVERY_MS;

    if already_down && !recovered {
        let _ = ctx.tx.send(HookEvent::KeyRepeat(slot_key));
    } else {
        let _ = ctx.tx.send(HookEvent::KeyDown(slot_key));
    }

    DefWindowProcW(hwnd, msg, wparam, lparam)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_vid_pid_and_interface_from_hid_path() {
        let path = r"\\?\HID#VID_248A&PID_8353&MI_01#7&2092438b&0&0000#{884b96c3-56ef-11d1-bc8c-00a0c91405dd}";
        assert_eq!(extract_vid_pid(path).as_deref(), Some("VID_248A&PID_8353"));
        assert_eq!(extract_interface_tag(path).as_deref(), Some("MI_01"));
    }

    #[test]
    fn matches_exact_device_first_and_falls_back_to_vid_pid_when_unplugged() {
        let kb1 = ConnectedKeyboard {
            device_id: r"\\?\hid#vid_248a&pid_8353&mi_01#port1".into(),
            vid_pid: Some("VID_248A&PID_8353".into()),
            interface_tag: Some("MI_01".into()),
            name: "Telink Wireless Receiver [MI_01]".into(),
            key_count: 173,
        };
        let kb2_same_model_other_port = ConnectedKeyboard {
            device_id: r"\\?\hid#vid_248a&pid_8353&mi_01#port2".into(),
            vid_pid: Some("VID_248A&PID_8353".into()),
            interface_tag: Some("MI_01".into()),
            name: "Telink Wireless Receiver [MI_01]".into(),
            key_count: 173,
        };

        // When exact port1 is connected, twin keyboard on port2 must NOT match
        assert!(device_matches_target(
            &kb1,
            Some(&kb1.device_id),
            Some("VID_248A&PID_8353"),
            true
        ));
        assert!(!device_matches_target(
            &kb2_same_model_other_port,
            Some(&kb1.device_id),
            Some("VID_248A&PID_8353"),
            true
        ));

        // When port1 is unplugged (user moved USB dongle to port2), fallback to VID/PID matches!
        assert!(device_matches_target(
            &kb2_same_model_other_port,
            Some(&kb1.device_id),
            Some("VID_248A&PID_8353"),
            false
        ));
    }

    #[cfg(windows)]
    #[test]
    fn enumerates_real_connected_keyboards() {
        let list = list_connected_keyboards();
        assert!(
            !list.is_empty(),
            "Expected at least one connected HID/PS2 keyboard on Windows"
        );
    }
}

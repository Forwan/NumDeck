use crate::config::schema::{MediaCommand, TextInputMode};
use crate::hook::numpad::{is_extended_vk, key_name_to_vk, VK_NUMLOCK, VK_RETURN};
use crate::hook::NUMDECK_EXTRA_INFO;
use std::time::Duration;

#[cfg(windows)]
use windows::Win32::Foundation::{HANDLE, HGLOBAL, HWND};
#[cfg(windows)]
use windows::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, GetClipboardData, OpenClipboard, SetClipboardData,
};
#[cfg(windows)]
use windows::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
#[cfg(windows)]
use windows::Win32::System::Ole::CF_UNICODETEXT;
#[cfg(windows)]
use windows::Win32::UI::Input::KeyboardAndMouse::{
    SendInput, INPUT, INPUT_0, INPUT_KEYBOARD, KEYBDINPUT, KEYBD_EVENT_FLAGS,
    KEYEVENTF_EXTENDEDKEY, KEYEVENTF_KEYUP, KEYEVENTF_UNICODE, VIRTUAL_KEY, VK_MEDIA_NEXT_TRACK,
    VK_MEDIA_PLAY_PAUSE, VK_MEDIA_PREV_TRACK, VK_MEDIA_STOP,
};

#[cfg(windows)]
fn make_vk_input(vk: u16, key_up: bool) -> INPUT {
    let mut flags = KEYBD_EVENT_FLAGS(0);
    if is_extended_vk(vk as u32) {
        flags |= KEYEVENTF_EXTENDEDKEY;
    }
    if key_up {
        flags |= KEYEVENTF_KEYUP;
    }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(vk),
                wScan: 0,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: NUMDECK_EXTRA_INFO,
            },
        },
    }
}

#[cfg(windows)]
fn make_unicode_input(code_unit: u16, key_up: bool) -> INPUT {
    let mut flags = KEYEVENTF_UNICODE;
    if key_up {
        flags |= KEYEVENTF_KEYUP;
    }
    INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(0),
                wScan: code_unit,
                dwFlags: flags,
                time: 0,
                dwExtraInfo: NUMDECK_EXTRA_INFO,
            },
        },
    }
}

#[cfg(windows)]
fn dispatch_inputs(inputs: &[INPUT]) {
    if inputs.is_empty() {
        return;
    }
    unsafe {
        SendInput(inputs, std::mem::size_of::<INPUT>() as i32);
    }
}

#[cfg(windows)]
pub fn send_hotkey(keys: &[String]) -> Result<(), String> {
    let vks: Vec<u16> = keys
        .iter()
        .filter_map(|k| key_name_to_vk(k).map(|vk| vk as u16))
        .collect();
    if vks.is_empty() {
        return Err("Kombinasi hotkey kosong atau tidak valid".into());
    }

    let down: Vec<INPUT> = vks.iter().map(|&vk| make_vk_input(vk, false)).collect();
    let up: Vec<INPUT> = vks.iter().rev().map(|&vk| make_vk_input(vk, true)).collect();

    dispatch_inputs(&down);
    std::thread::sleep(Duration::from_millis(16));
    dispatch_inputs(&up);
    Ok(())
}

#[cfg(windows)]
pub fn send_media_command(cmd: MediaCommand) {
    let vk = match cmd {
        MediaCommand::PlayPause => VK_MEDIA_PLAY_PAUSE.0,
        MediaCommand::Next => VK_MEDIA_NEXT_TRACK.0,
        MediaCommand::Previous => VK_MEDIA_PREV_TRACK.0,
        MediaCommand::Stop => VK_MEDIA_STOP.0,
    };
    let inputs = [make_vk_input(vk, false), make_vk_input(vk, true)];
    dispatch_inputs(&inputs);
}

#[cfg(windows)]
pub fn toggle_physical_numlock() {
    let down = INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(VK_NUMLOCK as u16),
                wScan: 0x45,
                dwFlags: KEYEVENTF_EXTENDEDKEY,
                time: 0,
                dwExtraInfo: NUMDECK_EXTRA_INFO,
            },
        },
    };
    let up = INPUT {
        r#type: INPUT_KEYBOARD,
        Anonymous: INPUT_0 {
            ki: KEYBDINPUT {
                wVk: VIRTUAL_KEY(VK_NUMLOCK as u16),
                wScan: 0x45,
                dwFlags: KEYEVENTF_EXTENDEDKEY | KEYEVENTF_KEYUP,
                time: 0,
                dwExtraInfo: NUMDECK_EXTRA_INFO,
            },
        },
    };
    dispatch_inputs(&[down]);
    std::thread::sleep(Duration::from_millis(18));
    dispatch_inputs(&[up]);
    std::thread::sleep(Duration::from_millis(24));
}

/// Attempts to align Windows hardware NumLock to `desired_on`.
/// Returns the actual resulting Windows NumLock state.
#[cfg(windows)]
pub fn set_physical_numlock(desired_on: bool) -> bool {
    let current = crate::hook::is_numlock_currently_on();
    if current != desired_on {
        toggle_physical_numlock();
    }
    crate::hook::is_numlock_currently_on()
}

#[cfg(windows)]
pub fn send_text_snippet(text: &str, mode: TextInputMode) -> Result<(), String> {
    if text.is_empty() {
        return Ok(());
    }
    match mode {
        TextInputMode::UnicodeTyping => {
            let mut inputs = Vec::with_capacity(text.len() * 2);
            for ch in text.chars() {
                if ch == '\r' {
                    continue;
                }
                if ch == '\n' {
                    inputs.push(make_vk_input(VK_RETURN as u16, false));
                    inputs.push(make_vk_input(VK_RETURN as u16, true));
                } else {
                    let mut buf = [0u16; 2];
                    for &mut unit in ch.encode_utf16(&mut buf) {
                        inputs.push(make_unicode_input(unit, false));
                        inputs.push(make_unicode_input(unit, true));
                    }
                }
            }
            dispatch_inputs(&inputs);
            Ok(())
        }
        TextInputMode::ClipboardPaste => paste_via_clipboard(text),
    }
}

#[cfg(windows)]
fn get_clipboard_text() -> Option<String> {
    unsafe {
        if OpenClipboard(HWND(std::ptr::null_mut())).is_err() {
            return None;
        }
        let result = (|| {
            let handle = GetClipboardData(CF_UNICODETEXT.0 as u32).ok()?;
            let ptr = GlobalLock(HGLOBAL(handle.0)) as *const u16;
            if ptr.is_null() {
                return None;
            }
            let mut len = 0usize;
            while *ptr.add(len) != 0 {
                len += 1;
            }
            let slice = std::slice::from_raw_parts(ptr, len);
            let s = String::from_utf16_lossy(slice);
            let _ = GlobalUnlock(HGLOBAL(handle.0));
            Some(s)
        })();
        let _ = CloseClipboard();
        result
    }
}

#[cfg(windows)]
fn set_clipboard_text(text: &str) -> Result<(), String> {
    unsafe {
        OpenClipboard(HWND(std::ptr::null_mut()))
            .map_err(|e| format!("Gagal membuka clipboard: {e}"))?;
        let _ = EmptyClipboard();

        let utf16: Vec<u16> = text.encode_utf16().chain(std::iter::once(0)).collect();
        let byte_len = utf16.len() * std::mem::size_of::<u16>();

        let alloc = GlobalAlloc(GMEM_MOVEABLE, byte_len);
        let hmem = match alloc {
            Ok(h) => h,
            Err(e) => {
                let _ = CloseClipboard();
                return Err(format!("Gagal alokasi clipboard: {e}"));
            }
        };

        let ptr = GlobalLock(hmem) as *mut u16;
        if !ptr.is_null() {
            std::ptr::copy_nonoverlapping(utf16.as_ptr(), ptr, utf16.len());
            let _ = GlobalUnlock(hmem);
            let _ = SetClipboardData(CF_UNICODETEXT.0 as u32, HANDLE(hmem.0));
        }
        let _ = CloseClipboard();
        Ok(())
    }
}

#[cfg(windows)]
fn paste_via_clipboard(text: &str) -> Result<(), String> {
    let previous = get_clipboard_text();
    set_clipboard_text(text)?;
    std::thread::sleep(Duration::from_millis(20));
    send_hotkey(&["Ctrl".into(), "V".into()])?;
    std::thread::sleep(Duration::from_millis(90));
    if let Some(prev) = previous {
        let _ = set_clipboard_text(&prev);
    }
    Ok(())
}

#[cfg(not(windows))]
pub fn send_hotkey(_keys: &[String]) -> Result<(), String> {
    Ok(())
}

#[cfg(not(windows))]
pub fn send_media_command(_cmd: MediaCommand) {}

#[cfg(not(windows))]
pub fn toggle_physical_numlock() {}

#[cfg(not(windows))]
pub fn set_physical_numlock(desired_on: bool) -> bool {
    desired_on
}

#[cfg(not(windows))]
pub fn send_text_snippet(_text: &str, _mode: TextInputMode) -> Result<(), String> {
    Ok(())
}

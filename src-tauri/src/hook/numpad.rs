use crate::config::schema::NumpadKey;

// Standard Windows Virtual Key constants
pub const VK_BACK: u32 = 0x08;
pub const VK_TAB: u32 = 0x09;
pub const VK_CLEAR: u32 = 0x0C;
pub const VK_RETURN: u32 = 0x0D;
pub const VK_SHIFT: u32 = 0x10;
pub const VK_CONTROL: u32 = 0x11;
pub const VK_MENU: u32 = 0x12; // Alt
pub const VK_PAUSE: u32 = 0x13;
pub const VK_CAPITAL: u32 = 0x14;
pub const VK_ESCAPE: u32 = 0x1B;
pub const VK_SPACE: u32 = 0x20;
pub const VK_PRIOR: u32 = 0x21; // Page Up
pub const VK_NEXT: u32 = 0x22; // Page Down
pub const VK_END: u32 = 0x23;
pub const VK_HOME: u32 = 0x24;
pub const VK_LEFT: u32 = 0x25;
pub const VK_UP: u32 = 0x26;
pub const VK_RIGHT: u32 = 0x27;
pub const VK_DOWN: u32 = 0x28;
pub const VK_SNAPSHOT: u32 = 0x2C; // PrintScreen
pub const VK_INSERT: u32 = 0x2D;
pub const VK_DELETE: u32 = 0x2E;
pub const VK_LWIN: u32 = 0x5B;
pub const VK_NUMPAD0: u32 = 0x60;
pub const VK_NUMPAD1: u32 = 0x61;
pub const VK_NUMPAD2: u32 = 0x62;
pub const VK_NUMPAD3: u32 = 0x63;
pub const VK_NUMPAD4: u32 = 0x64;
pub const VK_NUMPAD5: u32 = 0x65;
pub const VK_NUMPAD6: u32 = 0x66;
pub const VK_NUMPAD7: u32 = 0x67;
pub const VK_NUMPAD8: u32 = 0x68;
pub const VK_NUMPAD9: u32 = 0x69;
pub const VK_MULTIPLY: u32 = 0x6A;
pub const VK_ADD: u32 = 0x6B;
pub const VK_SUBTRACT: u32 = 0x6D;
pub const VK_DECIMAL: u32 = 0x6E;
pub const VK_DIVIDE: u32 = 0x6F;
pub const VK_F1: u32 = 0x70;
pub const VK_NUMLOCK: u32 = 0x90;
pub const VK_SCROLL: u32 = 0x91;

pub const MOD_CTRL: u64 = 1 << 0;
pub const MOD_ALT: u64 = 1 << 1;
pub const MOD_SHIFT: u64 = 1 << 2;
pub const MOD_WIN: u64 = 1 << 3;

/// Pure Windows Virtual Key + Extended Flag mapper for all 17 physical Numpad keys.
///
/// Key distinction on Windows:
/// - Dedicated navigation & arrow keys ALWAYS have `is_extended == true`.
/// - Numpad navigation keys (when NumLock is OFF) ALWAYS have `is_extended == false`.
/// - Numpad Enter ALWAYS has `VK_RETURN` with `is_extended == true` (Main Enter has `false`).
pub fn map_vk_to_numpad(vk_code: u32, is_extended: bool) -> Option<NumpadKey> {
    match vk_code {
        VK_NUMLOCK => Some(NumpadKey::NumLock),
        VK_DIVIDE => Some(NumpadKey::Divide),
        VK_MULTIPLY => Some(NumpadKey::Multiply),
        VK_SUBTRACT => Some(NumpadKey::Subtract),
        VK_ADD => Some(NumpadKey::Add),

        // Numpad Enter has LLKHF_EXTENDED = true; Main Enter has false.
        VK_RETURN if is_extended => Some(NumpadKey::Enter),

        // NumLock ON digits & decimal
        VK_NUMPAD0 => Some(NumpadKey::Num0),
        VK_NUMPAD1 => Some(NumpadKey::Num1),
        VK_NUMPAD2 => Some(NumpadKey::Num2),
        VK_NUMPAD3 => Some(NumpadKey::Num3),
        VK_NUMPAD4 => Some(NumpadKey::Num4),
        VK_NUMPAD5 => Some(NumpadKey::Num5),
        VK_NUMPAD6 => Some(NumpadKey::Num6),
        VK_NUMPAD7 => Some(NumpadKey::Num7),
        VK_NUMPAD8 => Some(NumpadKey::Num8),
        VK_NUMPAD9 => Some(NumpadKey::Num9),
        VK_DECIMAL => Some(NumpadKey::Decimal),

        // NumLock OFF equivalents — ONLY when is_extended == false!
        // Dedicated Insert/Delete/Home/End/PgUp/PgDn/Arrows have is_extended == true and pass through.
        VK_INSERT if !is_extended => Some(NumpadKey::Num0),
        VK_END if !is_extended => Some(NumpadKey::Num1),
        VK_DOWN if !is_extended => Some(NumpadKey::Num2),
        VK_NEXT if !is_extended => Some(NumpadKey::Num3),
        VK_LEFT if !is_extended => Some(NumpadKey::Num4),
        VK_CLEAR if !is_extended => Some(NumpadKey::Num5),
        VK_RIGHT if !is_extended => Some(NumpadKey::Num6),
        VK_HOME if !is_extended => Some(NumpadKey::Num7),
        VK_UP if !is_extended => Some(NumpadKey::Num8),
        VK_PRIOR if !is_extended => Some(NumpadKey::Num9),
        VK_DELETE if !is_extended => Some(NumpadKey::Decimal),

        _ => None,
    }
}

/// Infers the true hardware NumLock state directly from Windows' kernel-translated `vkCode`
/// for Numpad digit and decimal keys (must only be trusted when Shift is NOT held).
/// Returns `None` for operator keys (`/`, `*`, `-`, `+`, `Enter`) and non-numpad keys.
pub fn infer_numlock_from_vk(vk_code: u32, is_extended: bool) -> Option<bool> {
    if is_extended {
        return None;
    }
    match vk_code {
        VK_NUMPAD0..=VK_NUMPAD9 | VK_DECIMAL => Some(true),
        VK_INSERT | VK_END | VK_DOWN | VK_NEXT | VK_LEFT | VK_CLEAR | VK_RIGHT | VK_HOME
        | VK_UP | VK_PRIOR | VK_DELETE => Some(false),
        _ => None,
    }
}

/// Maps human-readable key names (used in Hotkey actions & Custom Toggle Hotkey) to Windows VK codes.
pub fn key_name_to_vk(name: &str) -> Option<u32> {
    let trimmed = name.trim();
    if trimmed.len() == 1 {
        let ch = trimmed.chars().next()?;
        let upper = ch.to_ascii_uppercase();
        if upper.is_ascii_uppercase() || upper.is_ascii_digit() {
            return Some(upper as u32);
        }
        return match ch {
            ';' | ':' => Some(0xBA),
            '=' | '+' => Some(0xBB),
            ',' | '<' => Some(0xBC),
            '-' | '_' => Some(0xBD),
            '.' | '>' => Some(0xBE),
            '/' | '?' => Some(0xBF),
            '`' | '~' => Some(0xC0),
            '[' | '{' => Some(0xDB),
            '\\' | '|' => Some(0xDC),
            ']' | '}' => Some(0xDD),
            '\'' | '"' => Some(0xDE),
            _ => None,
        };
    }

    match trimmed.to_ascii_lowercase().as_str() {
        "ctrl" | "control" | "lctrl" => Some(VK_CONTROL),
        "alt" | "menu" | "lalt" => Some(VK_MENU),
        "shift" | "lshift" => Some(VK_SHIFT),
        "win" | "meta" | "super" | "cmd" => Some(VK_LWIN),
        "enter" | "return" => Some(VK_RETURN),
        "tab" => Some(VK_TAB),
        "space" | " " => Some(VK_SPACE),
        "esc" | "escape" => Some(VK_ESCAPE),
        "backspace" | "back" => Some(VK_BACK),
        "delete" | "del" => Some(VK_DELETE),
        "insert" | "ins" => Some(VK_INSERT),
        "home" => Some(VK_HOME),
        "end" => Some(VK_END),
        "pageup" | "pgup" => Some(VK_PRIOR),
        "pagedown" | "pgdn" => Some(VK_NEXT),
        "up" | "arrowup" => Some(VK_UP),
        "down" | "arrowdown" => Some(VK_DOWN),
        "left" | "arrowleft" => Some(VK_LEFT),
        "right" | "arrowright" => Some(VK_RIGHT),
        "capslock" => Some(VK_CAPITAL),
        "numlock" => Some(VK_NUMLOCK),
        "scrolllock" => Some(VK_SCROLL),
        "pause" | "break" => Some(VK_PAUSE),
        "printscreen" | "prtsc" => Some(VK_SNAPSHOT),
        "f1" => Some(VK_F1),
        "f2" => Some(VK_F1 + 1),
        "f3" => Some(VK_F1 + 2),
        "f4" => Some(VK_F1 + 3),
        "f5" => Some(VK_F1 + 4),
        "f6" => Some(VK_F1 + 5),
        "f7" => Some(VK_F1 + 6),
        "f8" => Some(VK_F1 + 7),
        "f9" => Some(VK_F1 + 8),
        "f10" => Some(VK_F1 + 9),
        "f11" => Some(VK_F1 + 10),
        "f12" => Some(VK_F1 + 11),
        "f13" => Some(VK_F1 + 12),
        "f14" => Some(VK_F1 + 13),
        "f15" => Some(VK_F1 + 14),
        "f16" => Some(VK_F1 + 15),
        "f17" => Some(VK_F1 + 16),
        "f18" => Some(VK_F1 + 17),
        "f19" => Some(VK_F1 + 18),
        "f20" => Some(VK_F1 + 19),
        "f21" => Some(VK_F1 + 20),
        "f22" => Some(VK_F1 + 21),
        "f23" => Some(VK_F1 + 22),
        "f24" => Some(VK_F1 + 23),
        _ => None,
    }
}

pub fn is_extended_vk(vk: u32) -> bool {
    matches!(
        vk,
        VK_INSERT
            | VK_DELETE
            | VK_HOME
            | VK_END
            | VK_PRIOR
            | VK_NEXT
            | VK_LEFT
            | VK_RIGHT
            | VK_UP
            | VK_DOWN
            | VK_DIVIDE
            | VK_LWIN
            | VK_SNAPSHOT
    )
}

/// Packs a custom toggle hotkey (modifiers + main key VK) into a lock-free `u64`.
/// Layout: bits 0..7 = modifier mask (MOD_CTRL/ALT/SHIFT/WIN), bits 8..23 = main VK code.
/// Returns 0 if invalid/empty.
pub fn pack_custom_hotkey(keys: &[String]) -> u64 {
    let mut mods = 0u64;
    let mut main_vk = 0u64;
    for k in keys {
        match k.trim().to_ascii_lowercase().as_str() {
            "ctrl" | "control" | "lctrl" => mods |= MOD_CTRL,
            "alt" | "menu" | "lalt" => mods |= MOD_ALT,
            "shift" | "lshift" => mods |= MOD_SHIFT,
            "win" | "meta" | "super" => mods |= MOD_WIN,
            other => {
                if let Some(vk) = key_name_to_vk(other) {
                    main_vk = vk as u64;
                }
            }
        }
    }
    if main_vk == 0 {
        return 0;
    }
    mods | (main_vk << 8)
}

pub fn unpack_custom_hotkey(packed: u64) -> Option<(u64, u32)> {
    if packed == 0 {
        return None;
    }
    let mods = packed & 0xFF;
    let vk = ((packed >> 8) & 0xFFFF) as u32;
    if vk == 0 {
        None
    } else {
        Some((mods, vk))
    }
}

/// Formats a Windows virtual key + extended flag into a crisp short keycap engraving label
/// (used when the user binds a custom physical trigger key from another keyboard).
pub fn vk_to_short_label(vk: u32, is_extended: bool) -> String {
    if let Some(nk) = map_vk_to_numpad(vk, is_extended) {
        return match nk {
            NumpadKey::NumLock => "NUM".into(),
            NumpadKey::Divide => "N/".into(),
            NumpadKey::Multiply => "N*".into(),
            NumpadKey::Subtract => "N-".into(),
            NumpadKey::Add => "N+".into(),
            NumpadKey::Enter => "NENT".into(),
            NumpadKey::Decimal => "N.".into(),
            NumpadKey::Num0 => "N0".into(),
            NumpadKey::Num1 => "N1".into(),
            NumpadKey::Num2 => "N2".into(),
            NumpadKey::Num3 => "N3".into(),
            NumpadKey::Num4 => "N4".into(),
            NumpadKey::Num5 => "N5".into(),
            NumpadKey::Num6 => "N6".into(),
            NumpadKey::Num7 => "N7".into(),
            NumpadKey::Num8 => "N8".into(),
            NumpadKey::Num9 => "N9".into(),
        };
    }

    if (0x41..=0x5A).contains(&vk) || (0x30..=0x39).contains(&vk) {
        return (vk as u8 as char).to_string();
    }
    if (VK_F1..=VK_F1 + 23).contains(&vk) {
        return format!("F{}", vk - VK_F1 + 1);
    }

    match vk {
        VK_ESCAPE => "ESC".into(),
        VK_TAB => "TAB".into(),
        VK_BACK => "BKSP".into(),
        VK_RETURN => "ENT".into(),
        VK_SPACE => "SPC".into(),
        VK_INSERT => "INS".into(),
        VK_DELETE => "DEL".into(),
        VK_HOME => "HOME".into(),
        VK_END => "END".into(),
        VK_PRIOR => "PGUP".into(),
        VK_NEXT => "PGDN".into(),
        VK_UP => "↑".into(),
        VK_DOWN => "↓".into(),
        VK_LEFT => "←".into(),
        VK_RIGHT => "→".into(),
        VK_CAPITAL => "CAPS".into(),
        VK_SCROLL => "SCRL".into(),
        VK_PAUSE => "PAUS".into(),
        VK_SNAPSHOT => "PRTS".into(),
        0xBA => ";".into(),
        0xBB => "=".into(),
        0xBC => ",".into(),
        0xBD => "-".into(),
        0xBE => ".".into(),
        0xBF => "/".into(),
        0xC0 => "`".into(),
        0xDB => "[".into(),
        0xDC => "\\".into(),
        0xDD => "]".into(),
        0xDE => "'".into(),
        _ => format!("K{:02X}", vk),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn maps_all_17_numpad_keys_with_numlock_on() {
        assert_eq!(map_vk_to_numpad(VK_NUMLOCK, true), Some(NumpadKey::NumLock));
        assert_eq!(map_vk_to_numpad(VK_DIVIDE, true), Some(NumpadKey::Divide));
        assert_eq!(
            map_vk_to_numpad(VK_MULTIPLY, false),
            Some(NumpadKey::Multiply)
        );
        assert_eq!(
            map_vk_to_numpad(VK_SUBTRACT, false),
            Some(NumpadKey::Subtract)
        );
        assert_eq!(map_vk_to_numpad(VK_ADD, false), Some(NumpadKey::Add));
        assert_eq!(map_vk_to_numpad(VK_RETURN, true), Some(NumpadKey::Enter));
        assert_eq!(map_vk_to_numpad(VK_NUMPAD0, false), Some(NumpadKey::Num0));
        assert_eq!(map_vk_to_numpad(VK_NUMPAD1, false), Some(NumpadKey::Num1));
        assert_eq!(map_vk_to_numpad(VK_NUMPAD2, false), Some(NumpadKey::Num2));
        assert_eq!(map_vk_to_numpad(VK_NUMPAD3, false), Some(NumpadKey::Num3));
        assert_eq!(map_vk_to_numpad(VK_NUMPAD4, false), Some(NumpadKey::Num4));
        assert_eq!(map_vk_to_numpad(VK_NUMPAD5, false), Some(NumpadKey::Num5));
        assert_eq!(map_vk_to_numpad(VK_NUMPAD6, false), Some(NumpadKey::Num6));
        assert_eq!(map_vk_to_numpad(VK_NUMPAD7, false), Some(NumpadKey::Num7));
        assert_eq!(map_vk_to_numpad(VK_NUMPAD8, false), Some(NumpadKey::Num8));
        assert_eq!(map_vk_to_numpad(VK_NUMPAD9, false), Some(NumpadKey::Num9));
        assert_eq!(
            map_vk_to_numpad(VK_DECIMAL, false),
            Some(NumpadKey::Decimal)
        );
    }

    #[test]
    fn maps_numpad_keys_when_numlock_off_non_extended() {
        assert_eq!(map_vk_to_numpad(VK_INSERT, false), Some(NumpadKey::Num0));
        assert_eq!(map_vk_to_numpad(VK_END, false), Some(NumpadKey::Num1));
        assert_eq!(map_vk_to_numpad(VK_DOWN, false), Some(NumpadKey::Num2));
        assert_eq!(map_vk_to_numpad(VK_NEXT, false), Some(NumpadKey::Num3));
        assert_eq!(map_vk_to_numpad(VK_LEFT, false), Some(NumpadKey::Num4));
        assert_eq!(map_vk_to_numpad(VK_CLEAR, false), Some(NumpadKey::Num5));
        assert_eq!(map_vk_to_numpad(VK_RIGHT, false), Some(NumpadKey::Num6));
        assert_eq!(map_vk_to_numpad(VK_HOME, false), Some(NumpadKey::Num7));
        assert_eq!(map_vk_to_numpad(VK_UP, false), Some(NumpadKey::Num8));
        assert_eq!(map_vk_to_numpad(VK_PRIOR, false), Some(NumpadKey::Num9));
        assert_eq!(map_vk_to_numpad(VK_DELETE, false), Some(NumpadKey::Decimal));
    }

    #[test]
    fn never_misclassifies_dedicated_arrows_nav_or_main_enter() {
        // Dedicated arrow & nav keys ALWAYS set LLKHF_EXTENDED = true
        for vk in [
            VK_INSERT, VK_DELETE, VK_HOME, VK_END, VK_PRIOR, VK_NEXT, VK_UP, VK_DOWN, VK_LEFT,
            VK_RIGHT,
        ] {
            assert_eq!(
                map_vk_to_numpad(vk, true),
                None,
                "Extended VK 0x{:X} must NOT be treated as Numpad!",
                vk
            );
        }
        // Main Enter ALWAYS has is_extended = false
        assert_eq!(map_vk_to_numpad(VK_RETURN, false), None);
        // Regular letters / top-row numbers must never map
        assert_eq!(map_vk_to_numpad('A' as u32, false), None);
        assert_eq!(map_vk_to_numpad('1' as u32, false), None);
    }

    #[test]
    fn packs_and_unpacks_custom_toggle_hotkey() {
        let packed = pack_custom_hotkey(&["Ctrl".into(), "Alt".into(), "N".into()]);
        assert_eq!(unpack_custom_hotkey(packed), Some((MOD_CTRL | MOD_ALT, 'N' as u32)));

        let scroll = pack_custom_hotkey(&["ScrollLock".into()]);
        assert_eq!(unpack_custom_hotkey(scroll), Some((0, VK_SCROLL)));

        assert_eq!(unpack_custom_hotkey(pack_custom_hotkey(&[])), None);
    }

    #[test]
    fn infers_hardware_numlock_state_from_vk_code() {
        assert_eq!(infer_numlock_from_vk(VK_NUMPAD8, false), Some(true));
        assert_eq!(infer_numlock_from_vk(VK_DECIMAL, false), Some(true));
        assert_eq!(infer_numlock_from_vk(VK_UP, false), Some(false));
        assert_eq!(infer_numlock_from_vk(VK_DELETE, false), Some(false));
        // Dedicated arrow/nav (extended=true) and operators must return None
        assert_eq!(infer_numlock_from_vk(VK_UP, true), None);
        assert_eq!(infer_numlock_from_vk(VK_ADD, false), None);
        assert_eq!(infer_numlock_from_vk(VK_DIVIDE, true), None);
        assert_eq!(infer_numlock_from_vk(VK_RETURN, true), None);
    }
}

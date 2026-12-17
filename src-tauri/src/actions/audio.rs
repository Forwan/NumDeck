use crate::actions::icon_extract;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::Path;

#[cfg(windows)]
use windows::core::{Interface, PWSTR};
#[cfg(windows)]
use windows::Win32::Foundation::{CloseHandle, S_OK};
#[cfg(windows)]
use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
#[cfg(windows)]
use windows::Win32::Media::Audio::{
    eCapture, eCommunications, eConsole, eRender, AudioSessionStateActive,
    AudioSessionStateExpired, EDataFlow, ERole, IAudioSessionControl2, IAudioSessionManager2,
    IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator,
};
#[cfg(windows)]
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
    COINIT_MULTITHREADED,
};
#[cfg(windows)]
use windows::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, GetWindowThreadProcessId};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub struct AudioStatus {
    pub mic_muted: bool,
    pub speaker_muted: bool,
    pub speaker_volume: u8,
}

impl Default for AudioStatus {
    fn default() -> Self {
        Self {
            mic_muted: false,
            speaker_muted: false,
            speaker_volume: 50,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AudioAppSession {
    pub app_id: String,
    pub display_name: String,
    pub exe_path: String,
    pub volume: u8,
    pub muted: bool,
    pub active: bool,
    pub icon_data_url: Option<String>,
}

fn friendly_app_name(exe_name: &str, session_display_name: Option<&str>) -> String {
    let lower = exe_name.to_ascii_lowercase();
    let known = match lower.as_str() {
        "chrome.exe" => Some("Chrome"),
        "msedge.exe" => Some("Edge"),
        "firefox.exe" => Some("Firefox"),
        "brave.exe" => Some("Brave"),
        "opera.exe" | "opera_gx.exe" => Some("Opera"),
        "vivaldi.exe" => Some("Vivaldi"),
        "spotify.exe" => Some("Spotify"),
        "discord.exe" | "discordptb.exe" | "discordcanary.exe" => Some("Discord"),
        "obs64.exe" | "obs32.exe" => Some("OBS Studio"),
        "vlc.exe" => Some("VLC"),
        "mpc-hc64.exe" | "mpc-hc.exe" | "mpc-be64.exe" => Some("MPC"),
        "steamwebhelper.exe" | "steam.exe" => Some("Steam"),
        "teams.exe" | "ms-teams.exe" => Some("Teams"),
        "zoom.exe" => Some("Zoom"),
        "whatsapp.exe" => Some("WhatsApp"),
        "telegram.exe" => Some("Telegram"),
        "wmplayer.exe" | "microsoft.media.player.exe" => Some("Media Player"),
        "code.exe" => Some("VS Code"),
        "audacity.exe" => Some("Audacity"),
        "valorant-win64-shipping.exe" => Some("VALORANT"),
        "cs2.exe" => Some("CS2"),
        "dota2.exe" => Some("Dota 2"),
        "genshinimpact.exe" => Some("Genshin Impact"),
        "robloxplayerbeta.exe" => Some("Roblox"),
        "javaw.exe" => Some("Minecraft / Java"),
        "numdeck.exe" => Some("NumDeck"),
        _ => None,
    };
    if let Some(name) = known {
        return name.to_string();
    }

    if let Some(raw) = session_display_name {
        let trimmed = raw.trim();
        if !trimmed.is_empty()
            && !trimmed.starts_with('@')
            && !trimmed.contains('%')
            && !trimmed.contains('\\')
            && !trimmed.eq_ignore_ascii_case("audiosrv")
        {
            return trimmed.to_string();
        }
    }

    let stem = Path::new(exe_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(exe_name);
    stem.split(|c| c == '_' || c == '-' || c == '.')
        .filter(|part| !part.is_empty())
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(first) => format!("{}{}", first.to_uppercase(), chars.as_str()),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(windows)]
fn with_com<T, F>(f: F) -> Result<T, String>
where
    F: FnOnce() -> Result<T, String>,
{
    unsafe {
        let hr = CoInitializeEx(None, COINIT_MULTITHREADED);
        let should_uninit = hr.is_ok();
        let res = f();
        if should_uninit {
            CoUninitialize();
        }
        res
    }
}

#[cfg(windows)]
unsafe fn get_endpoint_volume(
    flow: EDataFlow,
    role: ERole,
) -> Result<IAudioEndpointVolume, String> {
    let enumerator: IMMDeviceEnumerator =
        CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
            .map_err(|e| format!("Core Audio enumerator error: {e}"))?;
    let device = enumerator
        .GetDefaultAudioEndpoint(flow, role)
        .map_err(|e| format!("Default audio endpoint tidak ditemukan: {e}"))?;
    device
        .Activate::<IAudioEndpointVolume>(CLSCTX_ALL, None)
        .map_err(|e| format!("Gagal aktivasi IAudioEndpointVolume: {e}"))
}

#[cfg(windows)]
unsafe fn get_session_manager() -> Result<IAudioSessionManager2, String> {
    let enumerator: IMMDeviceEnumerator =
        CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
            .map_err(|e| format!("Core Audio enumerator error: {e}"))?;
    let device = enumerator
        .GetDefaultAudioEndpoint(eRender, eConsole)
        .map_err(|e| format!("Default output audio tidak ditemukan: {e}"))?;
    device
        .Activate::<IAudioSessionManager2>(CLSCTX_ALL, None)
        .map_err(|e| format!("Gagal aktivasi IAudioSessionManager2: {e}"))
}

#[cfg(windows)]
fn query_process_exe_path(pid: u32) -> Option<String> {
    if pid == 0 {
        return None;
    }
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(
            handle,
            PROCESS_NAME_WIN32,
            PWSTR(buf.as_mut_ptr()),
            &mut len,
        )
        .is_ok();
        let _ = CloseHandle(handle);
        if !ok || len == 0 {
            return None;
        }
        Some(String::from_utf16_lossy(&buf[..len as usize]))
    }
}

#[cfg(windows)]
pub fn foreground_app_id() -> Option<String> {
    unsafe {
        let hwnd = GetForegroundWindow();
        if hwnd.0.is_null() {
            return None;
        }
        let mut pid = 0u32;
        GetWindowThreadProcessId(hwnd, Some(&mut pid));
        let exe_path = query_process_exe_path(pid)?;
        Path::new(&exe_path)
            .file_name()
            .and_then(|n| n.to_str())
            .map(|n| n.to_ascii_lowercase())
    }
}

#[cfg(windows)]
struct RawAppSession {
    app_id: String,
    display_name: String,
    exe_path: String,
    volume: u8,
    muted: bool,
    active: bool,
}

#[cfg(windows)]
unsafe fn enumerate_raw_sessions() -> Vec<RawAppSession> {
    let Ok(mgr) = get_session_manager() else {
        return Vec::new();
    };
    let Ok(enumerator) = mgr.GetSessionEnumerator() else {
        return Vec::new();
    };
    let count = enumerator.GetCount().unwrap_or(0);
    let mut grouped: HashMap<String, RawAppSession> = HashMap::new();

    for idx in 0..count {
        let Ok(ctrl) = enumerator.GetSession(idx) else {
            continue;
        };
        let state = match ctrl.GetState() {
            Ok(st) => st,
            Err(_) => continue,
        };
        if state == AudioSessionStateExpired {
            continue;
        }
        let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
            continue;
        };
        if ctrl2.IsSystemSoundsSession() == S_OK {
            continue;
        }
        let pid = ctrl2.GetProcessId().unwrap_or(0);
        if pid == 0 {
            continue;
        }
        let Some(exe_path) = query_process_exe_path(pid) else {
            continue;
        };
        let Some(exe_name) = Path::new(&exe_path).file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        let app_id = exe_name.to_ascii_lowercase();

        let Ok(simple_vol) = ctrl.cast::<ISimpleAudioVolume>() else {
            continue;
        };
        let vol = simple_vol
            .GetMasterVolume()
            .map(|v| (v * 100.0).round().clamp(0.0, 100.0) as u8)
            .unwrap_or(100);
        let muted = simple_vol
            .GetMute()
            .map(|b| b.as_bool())
            .unwrap_or(false);
        let is_active = state == AudioSessionStateActive;

        let raw_display_name = ctrl.GetDisplayName().ok().and_then(|pwstr| {
            let text = pwstr.to_string().ok();
            CoTaskMemFree(Some(pwstr.0 as *const _));
            text
        });
        let display_name = friendly_app_name(exe_name, raw_display_name.as_deref());

        if let Some(existing) = grouped.get_mut(&app_id) {
            if is_active && !existing.active {
                existing.volume = vol;
                existing.muted = muted;
                existing.active = true;
            } else if is_active == existing.active {
                existing.volume = existing.volume.max(vol);
                existing.muted = existing.muted && muted;
            }
            if existing.exe_path.is_empty() {
                existing.exe_path = exe_path;
            }
        } else {
            grouped.insert(
                app_id.clone(),
                RawAppSession {
                    app_id,
                    display_name,
                    exe_path,
                    volume: vol,
                    muted,
                    active: is_active,
                },
            );
        }
    }

    let mut list: Vec<RawAppSession> = grouped.into_values().collect();
    list.sort_by(|a, b| {
        b.active
            .cmp(&a.active)
            .then_with(|| a.display_name.to_ascii_lowercase().cmp(&b.display_name.to_ascii_lowercase()))
    });
    list
}

#[cfg(windows)]
fn attach_icons(raw_sessions: Vec<RawAppSession>) -> Vec<AudioAppSession> {
    raw_sessions
        .into_iter()
        .map(|s| {
            let icon_data_url = icon_extract::extract_app_icon_data_url_cached(&s.exe_path);
            AudioAppSession {
                app_id: s.app_id,
                display_name: s.display_name,
                exe_path: s.exe_path,
                volume: s.volume,
                muted: s.muted,
                active: s.active,
                icon_data_url,
            }
        })
        .collect()
}

#[cfg(windows)]
unsafe fn query_master_and_mic_unlocked() -> AudioStatus {
    let mut status = AudioStatus::default();
    if let Ok(spk) = get_endpoint_volume(eRender, eConsole) {
        if let Ok(muted) = spk.GetMute() {
            status.speaker_muted = muted.as_bool();
        }
        if let Ok(vol) = spk.GetMasterVolumeLevelScalar() {
            status.speaker_volume = (vol * 100.0).round().clamp(0.0, 100.0) as u8;
        }
    }
    if let Ok(mic) = get_endpoint_volume(eCapture, eCommunications)
        .or_else(|_| get_endpoint_volume(eCapture, eConsole))
    {
        if let Ok(muted) = mic.GetMute() {
            status.mic_muted = muted.as_bool();
        }
    }
    status
}

#[cfg(windows)]
pub fn query_audio_status() -> AudioStatus {
    with_com(|| unsafe { Ok(query_master_and_mic_unlocked()) }).unwrap_or_default()
}

#[cfg(windows)]
pub fn query_full_audio_snapshot() -> (AudioStatus, Vec<AudioAppSession>) {
    let (status, raw_sessions) = with_com(|| unsafe {
        let status = query_master_and_mic_unlocked();
        let sessions = enumerate_raw_sessions();
        Ok((status, sessions))
    })
    .unwrap_or_else(|_| (AudioStatus::default(), Vec::new()));

    // Extract/cache Shell icons outside MTA COM block for clean STA compatibility
    (status, attach_icons(raw_sessions))
}

#[cfg(windows)]
pub fn query_app_sessions() -> Vec<AudioAppSession> {
    let raw = with_com(|| unsafe { Ok(enumerate_raw_sessions()) }).unwrap_or_default();
    attach_icons(raw)
}

#[cfg(windows)]
unsafe fn collect_matching_app_volumes(
    target_app_id: &str,
) -> Result<Vec<(ISimpleAudioVolume, bool)>, String> {
    let mgr = get_session_manager()?;
    let enumerator = mgr
        .GetSessionEnumerator()
        .map_err(|e| format!("Gagal membaca daftar sesi audio: {e}"))?;
    let count = enumerator.GetCount().unwrap_or(0);
    let target_lower = target_app_id.trim().to_ascii_lowercase();
    let mut matches = Vec::new();

    for idx in 0..count {
        let Ok(ctrl) = enumerator.GetSession(idx) else {
            continue;
        };
        if ctrl.GetState().ok() == Some(AudioSessionStateExpired) {
            continue;
        }
        let Ok(ctrl2) = ctrl.cast::<IAudioSessionControl2>() else {
            continue;
        };
        if ctrl2.IsSystemSoundsSession() == S_OK {
            continue;
        }
        let pid = ctrl2.GetProcessId().unwrap_or(0);
        let Some(exe_path) = query_process_exe_path(pid) else {
            continue;
        };
        let Some(exe_name) = Path::new(&exe_path).file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if exe_name.eq_ignore_ascii_case(&target_lower) {
            if let Ok(simple_vol) = ctrl.cast::<ISimpleAudioVolume>() {
                let is_active = ctrl.GetState().ok() == Some(AudioSessionStateActive);
                matches.push((simple_vol, is_active));
            }
        }
    }

    if matches.is_empty() {
        return Err(format!(
            "Aplikasi '{target_app_id}' tidak sedang memiliki sesi audio aktif"
        ));
    }
    Ok(matches)
}

#[cfg(windows)]
pub fn adjust_app_volume(
    target_app_id: &str,
    delta_percent: i32,
) -> Result<(AudioStatus, Vec<AudioAppSession>), String> {
    let (status, raw_sessions) = with_com(|| unsafe {
        let matches = collect_matching_app_volumes(target_app_id)?;
        let primary = matches
            .iter()
            .find(|(_, active)| *active)
            .or_else(|| matches.first())
            .ok_or_else(|| "Sesi audio tidak ditemukan".to_string())?;
        let current = primary
            .0
            .GetMasterVolume()
            .map_err(|e| format!("Gagal membaca volume aplikasi: {e}"))?;
        let next = (current + (delta_percent as f32 / 100.0)).clamp(0.0, 1.0);
        for (vol, _) in &matches {
            let _ = vol.SetMasterVolume(next, std::ptr::null());
            if delta_percent > 0 {
                let _ = vol.SetMute(false, std::ptr::null());
            }
        }
        Ok((query_master_and_mic_unlocked(), enumerate_raw_sessions()))
    })?;
    Ok((status, attach_icons(raw_sessions)))
}

#[cfg(windows)]
pub fn set_app_volume(
    target_app_id: &str,
    percent: u8,
) -> Result<(AudioStatus, Vec<AudioAppSession>), String> {
    let (status, raw_sessions) = with_com(|| unsafe {
        let matches = collect_matching_app_volumes(target_app_id)?;
        let scalar = (percent.min(100) as f32) / 100.0;
        for (vol, _) in &matches {
            let _ = vol.SetMasterVolume(scalar, std::ptr::null());
            if percent > 0 {
                let _ = vol.SetMute(false, std::ptr::null());
            }
        }
        Ok((query_master_and_mic_unlocked(), enumerate_raw_sessions()))
    })?;
    Ok((status, attach_icons(raw_sessions)))
}

#[cfg(windows)]
pub fn toggle_app_mute(target_app_id: &str) -> Result<(AudioStatus, Vec<AudioAppSession>), String> {
    let (status, raw_sessions) = with_com(|| unsafe {
        let matches = collect_matching_app_volumes(target_app_id)?;
        let any_active = matches.iter().any(|(_, active)| *active);
        let currently_muted = matches
            .iter()
            .filter(|(_, active)| !any_active || *active)
            .all(|(vol, _)| vol.GetMute().map(|b| b.as_bool()).unwrap_or(false));
        let next_muted = !currently_muted;
        for (vol, _) in &matches {
            let _ = vol.SetMute(next_muted, std::ptr::null());
        }
        Ok((query_master_and_mic_unlocked(), enumerate_raw_sessions()))
    })?;
    Ok((status, attach_icons(raw_sessions)))
}

#[cfg(windows)]
pub fn toggle_mic_mute() -> Result<AudioStatus, String> {
    with_com(|| unsafe {
        let primary = get_endpoint_volume(eCapture, eCommunications)
            .or_else(|_| get_endpoint_volume(eCapture, eConsole))?;
        let current = primary
            .GetMute()
            .map_err(|e| format!("Gagal membaca status mic: {e}"))?
            .as_bool();
        let next = !current;
        primary
            .SetMute(next, std::ptr::null())
            .map_err(|e| format!("Gagal mengubah mute mic: {e}"))?;

        // Also mirror to default console capture device in case it's distinct
        if let Ok(console_mic) = get_endpoint_volume(eCapture, eConsole) {
            let _ = console_mic.SetMute(next, std::ptr::null());
        }
        Ok(query_master_and_mic_unlocked())
    })
}

#[cfg(windows)]
pub fn toggle_speaker_mute() -> Result<AudioStatus, String> {
    with_com(|| unsafe {
        let spk = get_endpoint_volume(eRender, eConsole)?;
        let current = spk
            .GetMute()
            .map_err(|e| format!("Gagal membaca status speaker: {e}"))?
            .as_bool();
        spk.SetMute(!current, std::ptr::null())
            .map_err(|e| format!("Gagal mengubah mute speaker: {e}"))?;
        Ok(query_master_and_mic_unlocked())
    })
}

#[cfg(windows)]
pub fn adjust_speaker_volume(delta_percent: i32) -> Result<AudioStatus, String> {
    with_com(|| unsafe {
        let spk = get_endpoint_volume(eRender, eConsole)?;
        let current = spk
            .GetMasterVolumeLevelScalar()
            .map_err(|e| format!("Gagal membaca volume: {e}"))?;
        let next = (current + (delta_percent as f32 / 100.0)).clamp(0.0, 1.0);
        spk.SetMasterVolumeLevelScalar(next, std::ptr::null())
            .map_err(|e| format!("Gagal mengatur volume: {e}"))?;
        if delta_percent > 0 {
            let _ = spk.SetMute(false, std::ptr::null());
        }
        Ok(query_master_and_mic_unlocked())
    })
}

#[cfg(windows)]
pub fn set_speaker_volume(percent: u8) -> Result<AudioStatus, String> {
    with_com(|| unsafe {
        let spk = get_endpoint_volume(eRender, eConsole)?;
        let scalar = (percent.min(100) as f32) / 100.0;
        spk.SetMasterVolumeLevelScalar(scalar, std::ptr::null())
            .map_err(|e| format!("Gagal mengatur volume: {e}"))?;
        if percent > 0 {
            let _ = spk.SetMute(false, std::ptr::null());
        }
        Ok(query_master_and_mic_unlocked())
    })
}

#[cfg(not(windows))]
pub fn query_audio_status() -> AudioStatus {
    AudioStatus::default()
}
#[cfg(not(windows))]
pub fn query_full_audio_snapshot() -> (AudioStatus, Vec<AudioAppSession>) {
    (AudioStatus::default(), Vec::new())
}
#[cfg(not(windows))]
pub fn query_app_sessions() -> Vec<AudioAppSession> {
    Vec::new()
}
#[cfg(not(windows))]
pub fn foreground_app_id() -> Option<String> {
    None
}
#[cfg(not(windows))]
pub fn adjust_app_volume(
    _target_app_id: &str,
    _delta_percent: i32,
) -> Result<(AudioStatus, Vec<AudioAppSession>), String> {
    Ok((AudioStatus::default(), Vec::new()))
}
#[cfg(not(windows))]
pub fn set_app_volume(
    _target_app_id: &str,
    _percent: u8,
) -> Result<(AudioStatus, Vec<AudioAppSession>), String> {
    Ok((AudioStatus::default(), Vec::new()))
}
#[cfg(not(windows))]
pub fn toggle_app_mute(
    _target_app_id: &str,
) -> Result<(AudioStatus, Vec<AudioAppSession>), String> {
    Ok((AudioStatus::default(), Vec::new()))
}
#[cfg(not(windows))]
pub fn toggle_mic_mute() -> Result<AudioStatus, String> {
    Ok(AudioStatus::default())
}
#[cfg(not(windows))]
pub fn toggle_speaker_mute() -> Result<AudioStatus, String> {
    Ok(AudioStatus::default())
}
#[cfg(not(windows))]
pub fn adjust_speaker_volume(_delta_percent: i32) -> Result<AudioStatus, String> {
    Ok(AudioStatus::default())
}
#[cfg(not(windows))]
pub fn set_speaker_volume(_percent: u8) -> Result<AudioStatus, String> {
    Ok(AudioStatus::default())
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn queries_real_windows_device_volume_range() {
        let (status, sessions) = query_full_audio_snapshot();
        assert!(status.speaker_volume <= 100);
        for s in &sessions {
            assert!(!s.app_id.is_empty());
            assert!(!s.display_name.is_empty());
            assert!(s.volume <= 100);
        }
    }

    #[test]
    fn friendly_names_clean_known_and_unknown_executables() {
        assert_eq!(friendly_app_name("Spotify.exe", None), "Spotify");
        assert_eq!(friendly_app_name("chrome.exe", Some("")), "Chrome");
        assert_eq!(
            friendly_app_name("my_custom_game.exe", Some("@%SystemRoot%\\sys.dll,-1")),
            "My Custom Game"
        );
        assert_eq!(
            friendly_app_name("unknownapp.exe", Some("Cool Player")),
            "Cool Player"
        );
    }
}

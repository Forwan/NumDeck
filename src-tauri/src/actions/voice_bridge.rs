use crate::actions::soundboard::{
    is_virtual_audio_device_name, list_audio_output_devices, pick_best_virtual_output,
    AudioOutputDeviceInfo,
};
use crate::config;
use crate::config::schema::SoundboardSettings;
use rodio::cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use rodio::cpal::{SampleFormat, Stream, StreamConfig, SupportedStreamConfig};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicUsize, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

#[cfg(windows)]
use std::ffi::c_void;
#[cfg(windows)]
use windows::core::{GUID, HRESULT, PCWSTR};
#[cfg(windows)]
use windows::Win32::Devices::FunctionDiscovery::PKEY_Device_FriendlyName;
#[cfg(windows)]
use windows::Win32::Foundation::{CloseHandle, HWND};
#[cfg(windows)]
use windows::Win32::Media::Audio::{
    eCapture, eCommunications, eConsole, eMultimedia, eRender, EDataFlow, ERole,
    IMMDeviceEnumerator, MMDeviceEnumerator, DEVICE_STATE_ACTIVE,
};
#[cfg(windows)]
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, CoTaskMemFree, CoUninitialize, CLSCTX_ALL,
    COINIT_MULTITHREADED, STGM_READ,
};
#[cfg(windows)]
use windows::Win32::System::Threading::{WaitForSingleObject, INFINITE};
#[cfg(windows)]
use windows::Win32::UI::Shell::{ShellExecuteExW, SEE_MASK_NOCLOSEPROCESS, SHELLEXECUTEINFOW};
#[cfg(windows)]
use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

/// Undocumented-but-universal Windows COM class used by EarTrumpet, SoundSwitch, and Voicemeeter
/// to switch the system Default Audio Endpoint without Admin UAC.
#[cfg(windows)]
const CLSID_POLICY_CONFIG_CLIENT: GUID = GUID::from_u128(0x870af99c_171d_4f9e_af0d_e63df40c2bc9);
#[cfg(windows)]
const IID_IPOLICY_CONFIG: GUID = GUID::from_u128(0xf8679f50_850a_41cf_9c72_430f290290c8);

const RESTORE_FILE_NAME: &str = "voice_bridge_restore.json";
const DEFAULT_VBCABLE_ZIP_FALLBACK: &str =
    "https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack46.zip";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AudioInputDeviceInfo {
    pub id: String,
    pub name: String,
    pub is_default: bool,
    pub is_virtual: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
pub struct VoiceBridgeStatus {
    pub active: bool,
    pub mic_device_name: Option<String>,
    pub virtual_render_name: Option<String>,
    pub virtual_capture_name: Option<String>,
    pub default_mic_switched: bool,
    pub previous_default_mic_name: Option<String>,
    pub has_virtual_cable: bool,
    pub mic_level: f32,
    pub last_error: Option<String>,
    pub input_devices: Vec<AudioInputDeviceInfo>,
    pub output_devices: Vec<AudioOutputDeviceInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VbCableInstallResult {
    pub installed: bool,
    pub virtual_cable_detected: bool,
    pub detected_render_name: Option<String>,
    pub detected_capture_name: Option<String>,
    pub reboot_recommended: bool,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct SavedDefaultMic {
    device_id: String,
    device_name: String,
}

/// Identifies virtual loopback audio cables (Capture or Render side) suitable for Voice Bridge.
pub fn is_virtual_capture_device_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    is_virtual_audio_device_name(name)
        || lower.contains("cable output")
        || lower.contains("voicemeeter out")
        || lower.contains("voicemeeter aux output")
        || lower.contains("voicemeeter vaio3 output")
        || lower.contains("virtual mic")
        || lower.contains("virtual audio")
}

/// Pure matcher that pairs a Virtual Render device (e.g. `CABLE Input (VB-Audio Virtual Cable)`)
/// with its corresponding Virtual Capture microphone (`CABLE Output (VB-Audio Virtual Cable)`).
pub fn find_matching_virtual_capture<'a>(
    render_name: &str,
    capture_devices: &'a [AudioInputDeviceInfo],
) -> Option<&'a AudioInputDeviceInfo> {
    let r_lower = render_name.to_ascii_lowercase();

    // 1. Exact Input -> Output name swap (covers VB-Cable, CABLE-A/B, VoiceMeeter VAIO/Aux/VAIO3)
    if r_lower.contains("input") {
        let expected = r_lower.replacen("input", "output", 1);
        if let Some(found) = capture_devices
            .iter()
            .find(|c| c.name.to_ascii_lowercase() == expected)
        {
            return Some(found);
        }
        // Partial stem match before parentheses (e.g. "cable input" -> "cable output")
        let expected_prefix = expected.split('(').next().unwrap_or("").trim();
        if !expected_prefix.is_empty() {
            if let Some(found) = capture_devices
                .iter()
                .find(|c| c.name.to_ascii_lowercase().contains(expected_prefix))
            {
                return Some(found);
            }
        }
    }

    // 2. Family-specific matches
    if r_lower.contains("cable-a") {
        if let Some(found) = capture_devices
            .iter()
            .find(|c| c.name.to_ascii_lowercase().contains("cable-a"))
        {
            return Some(found);
        }
    }
    if r_lower.contains("cable-b") {
        if let Some(found) = capture_devices
            .iter()
            .find(|c| c.name.to_ascii_lowercase().contains("cable-b"))
        {
            return Some(found);
        }
    }
    if r_lower.contains("vb-audio virtual cable") || r_lower.contains("cable input") {
        if let Some(found) = capture_devices
            .iter()
            .find(|c| c.name.to_ascii_lowercase().contains("cable output"))
        {
            return Some(found);
        }
    }
    if r_lower.contains("voicemeeter aux") {
        if let Some(found) = capture_devices.iter().find(|c| {
            let cl = c.name.to_ascii_lowercase();
            cl.contains("voicemeeter aux") && cl.contains("out")
        }) {
            return Some(found);
        }
    }
    if r_lower.contains("voicemeeter") {
        if let Some(found) = capture_devices
            .iter()
            .find(|c| c.name.to_ascii_lowercase().contains("voicemeeter"))
        {
            return Some(found);
        }
    }

    // 3. Generic fallback to any detected virtual capture device
    capture_devices.iter().find(|c| c.is_virtual)
}

/// Extracts the latest official `VBCABLE_Driver_Pack*.zip` download URL from vb-audio.com/Cable HTML.
pub fn parse_vbcable_zip_url_from_html(html: &str) -> Option<String> {
    let mut best: Option<(u32, String)> = None;
    let marker = "VBCABLE_Driver_Pack";
    let mut rest = html;
    while let Some(pos) = rest.find(marker) {
        let prefix = &rest[..pos];
        let start = prefix
            .rfind(|c: char| matches!(c, '"' | '\'' | '<' | '>' | ' ' | '\t' | '\r' | '\n'))
            .map(|i| i + 1)
            .unwrap_or(0);
        let after = &rest[pos..];
        if let Some(zip_end) = after.find(".zip") {
            let candidate = format!("{}{}", &prefix[start..], &after[..zip_end + 4]);
            if candidate.starts_with("https://download.vb-audio.com/")
                || candidate.starts_with("http://download.vb-audio.com/")
            {
                let digits: String = after[marker.len()..zip_end]
                    .chars()
                    .take_while(|c| c.is_ascii_digit())
                    .collect();
                let ver = digits.parse::<u32>().unwrap_or(0);
                if best.as_ref().map(|(v, _)| ver > *v).unwrap_or(true) {
                    best = Some((ver, candidate.replace("http://", "https://")));
                }
            }
        }
        rest = &rest[pos + marker.len()..];
    }
    best.map(|(_, url)| url)
}

fn restore_file_path() -> PathBuf {
    config::config_dir().join(RESTORE_FILE_NAME)
}

fn save_restore_mic_file(saved: &SavedDefaultMic) {
    let path = restore_file_path();
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(saved) {
        let _ = std::fs::write(path, json);
    }
}

fn load_restore_mic_file() -> Option<SavedDefaultMic> {
    let raw = std::fs::read_to_string(restore_file_path()).ok()?;
    serde_json::from_str::<SavedDefaultMic>(&raw).ok()
}

fn clear_restore_mic_file() {
    let _ = std::fs::remove_file(restore_file_path());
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
fn read_device_id_and_name(
    dev: &windows::Win32::Media::Audio::IMMDevice,
) -> Option<(String, String)> {
    unsafe {
        let raw_id = dev.GetId().ok()?;
        let id = raw_id.to_string().ok().unwrap_or_default();
        CoTaskMemFree(Some(raw_id.0 as *const c_void));
        if id.is_empty() {
            return None;
        }
        let store = dev.OpenPropertyStore(STGM_READ).ok()?;
        let prop = store.GetValue(&PKEY_Device_FriendlyName).ok()?;
        let name = prop.to_string().trim().to_string();
        if name.is_empty() {
            None
        } else {
            Some((id, name))
        }
    }
}

#[cfg(windows)]
pub fn get_default_endpoint_info(flow: EDataFlow) -> Option<(String, String)> {
    with_com(|| unsafe {
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|e| e.to_string())?;
        let dev = enumerator
            .GetDefaultAudioEndpoint(flow, eConsole)
            .or_else(|_| enumerator.GetDefaultAudioEndpoint(flow, eCommunications))
            .map_err(|e| e.to_string())?;
        read_device_id_and_name(&dev).ok_or_else(|| "Unable to read endpoint".into())
    })
    .ok()
}

/// Switches the Windows Default Audio Endpoint (Console + Multimedia + Communications) via
/// `IPolicyConfig::SetDefaultEndpoint` (vtable slot 13). Works on Windows 10/11 without UAC.
#[cfg(windows)]
pub fn set_default_audio_endpoint(device_id: &str) -> Result<(), String> {
    if device_id.trim().is_empty() {
        return Err("Empty audio endpoint ID".into());
    }
    let wide: Vec<u16> = device_id.encode_utf16().chain(std::iter::once(0)).collect();
    with_com(|| unsafe {
        let unknown: windows::core::IUnknown =
            CoCreateInstance(&CLSID_POLICY_CONFIG_CLIENT, None, CLSCTX_ALL)
                .map_err(|e| format!("Failed to create PolicyConfig COM client: {e}"))?;

        let mut raw_ptr: *mut c_void = std::ptr::null_mut();
        let qi_hr = windows::core::Interface::query(&unknown, &IID_IPOLICY_CONFIG, &mut raw_ptr);
        if qi_hr.is_err() || raw_ptr.is_null() {
            return Err(format!("IPolicyConfig QueryInterface failed: {qi_hr:?}"));
        }

        type SetDefaultEndpointFn =
            unsafe extern "system" fn(*mut c_void, PCWSTR, ERole) -> HRESULT;
        type ReleaseFn = unsafe extern "system" fn(*mut c_void) -> u32;

        let vtable = *(raw_ptr as *const *const usize);
        let set_default: SetDefaultEndpointFn = std::mem::transmute(*vtable.add(13));
        let release: ReleaseFn = std::mem::transmute(*vtable.add(2));

        let pcw = PCWSTR(wide.as_ptr());
        let hr1 = set_default(raw_ptr, pcw, eConsole);
        let hr2 = set_default(raw_ptr, pcw, eMultimedia);
        let hr3 = set_default(raw_ptr, pcw, eCommunications);
        let _ = release(raw_ptr);

        if hr1.is_err() && hr2.is_err() && hr3.is_err() {
            return Err(format!(
                "SetDefaultEndpoint failed (console={hr1:?}, comm={hr3:?})"
            ));
        }
        Ok(())
    })
}

#[cfg(not(windows))]
pub fn set_default_audio_endpoint(_device_id: &str) -> Result<(), String> {
    Err("Audio endpoint switching is only supported on Windows".into())
}

/// Enumerates all active Windows Recording (Microphone) endpoints with exact COM endpoint IDs.
#[cfg(windows)]
pub fn list_audio_input_devices() -> Vec<AudioInputDeviceInfo> {
    let default_id = get_default_endpoint_info(eCapture).map(|(id, _)| id);

    let res = with_com(|| unsafe {
        let enumerator: IMMDeviceEnumerator =
            CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)
                .map_err(|e| e.to_string())?;
        let collection = enumerator
            .EnumAudioEndpoints(eCapture, DEVICE_STATE_ACTIVE)
            .map_err(|e| e.to_string())?;
        let count = collection.GetCount().unwrap_or(0);
        let mut out = Vec::with_capacity(count as usize);
        for idx in 0..count {
            let Ok(dev) = collection.Item(idx) else {
                continue;
            };
            let Some((id, name)) = read_device_id_and_name(&dev) else {
                continue;
            };
            let is_default = default_id
                .as_deref()
                .map(|did| did.eq_ignore_ascii_case(&id))
                .unwrap_or(false);
            let is_virtual = is_virtual_capture_device_name(&name);
            out.push(AudioInputDeviceInfo {
                id,
                name,
                is_default,
                is_virtual,
            });
        }
        Ok(out)
    });

    let mut devices = res.unwrap_or_default();
    // Sort: real default mic first, then other real mics, then virtual mics last
    devices.sort_by(|a, b| {
        a.is_virtual
            .cmp(&b.is_virtual)
            .then_with(|| b.is_default.cmp(&a.is_default))
            .then_with(|| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()))
    });
    devices
}

#[cfg(not(windows))]
pub fn list_audio_input_devices() -> Vec<AudioInputDeviceInfo> {
    Vec::new()
}

/// Crash-recovery helper called on startup: if NumDeck was previously terminated unexpectedly
/// while Voice Bridge had switched the Windows Default Mic to a Virtual Cable, restore the
/// user's original real microphone immediately whenever Voice Bridge isn't enabled.
pub fn recover_orphaned_default_mic_on_startup(voice_bridge_enabled: bool) {
    if voice_bridge_enabled {
        return;
    }
    if let Some(saved) = load_restore_mic_file() {
        #[cfg(windows)]
        {
            if let Some((cur_id, cur_name)) = get_default_endpoint_info(eCapture) {
                if !cur_id.eq_ignore_ascii_case(&saved.device_id)
                    && is_virtual_capture_device_name(&cur_name)
                {
                    let _ = set_default_audio_endpoint(&saved.device_id);
                }
            }
        }
        clear_restore_mic_file();
    }
}

/// Restores the saved original real microphone (or falls back to the first non-virtual microphone).
fn restore_original_default_mic(saved_opt: Option<SavedDefaultMic>) -> Result<String, String> {
    let candidate = saved_opt.or_else(load_restore_mic_file);
    if let Some(saved) = candidate {
        set_default_audio_endpoint(&saved.device_id)?;
        clear_restore_mic_file();
        return Ok(saved.device_name);
    }

    // Fallback: pick first active non-virtual real microphone
    let inputs = list_audio_input_devices();
    let real_mic = inputs
        .into_iter()
        .find(|d| !d.is_virtual)
        .ok_or_else(|| "No physical microphone found to restore".to_string())?;
    set_default_audio_endpoint(&real_mic.id)?;
    clear_restore_mic_file();
    Ok(real_mic.name)
}

// ============================================================================
// LOCK-FREE REAL-TIME SPSC STEREO RING BUFFER + LINEAR RESAMPLER
// ============================================================================

/// Fixed power-of-two lock-free Single-Producer Single-Consumer ring buffer of interleaved stereo f32.
struct StereoRingBuffer {
    buf: Box<[AtomicU32]>,
    mask: usize,
    write_pos: AtomicUsize,
    read_pos: AtomicUsize,
    max_queued_samples: usize,
}

impl StereoRingBuffer {
    fn new(power_of_two_samples: usize, max_queued_samples: usize) -> Self {
        assert!(power_of_two_samples.is_power_of_two());
        let buf: Vec<AtomicU32> = (0..power_of_two_samples)
            .map(|_| AtomicU32::new(0))
            .collect();
        Self {
            buf: buf.into_boxed_slice(),
            mask: power_of_two_samples - 1,
            write_pos: AtomicUsize::new(0),
            read_pos: AtomicUsize::new(0),
            max_queued_samples: max_queued_samples.min(power_of_two_samples - 4),
        }
    }

    #[inline]
    fn push_stereo(&self, left: f32, right: f32) {
        let w = self.write_pos.load(Ordering::Relaxed);
        let r = self.read_pos.load(Ordering::Acquire);
        let queued = w.wrapping_sub(r);
        if queued >= self.max_queued_samples {
            // Softly advance read cursor by 2 stereo frames to prevent latency drift over hours
            let drop_samples = (queued - self.max_queued_samples / 2) & !1usize;
            self.read_pos.store(r.wrapping_add(drop_samples), Ordering::Release);
        }
        self.buf[w & self.mask].store(left.to_bits(), Ordering::Relaxed);
        self.buf[(w + 1) & self.mask].store(right.to_bits(), Ordering::Relaxed);
        self.write_pos.store(w.wrapping_add(2), Ordering::Release);
    }

    #[inline]
    fn pop_stereo(&self) -> Option<(f32, f32)> {
        let r = self.read_pos.load(Ordering::Relaxed);
        let w = self.write_pos.load(Ordering::Acquire);
        if w.wrapping_sub(r) < 2 {
            return None;
        }
        let left = f32::from_bits(self.buf[r & self.mask].load(Ordering::Relaxed));
        let right = f32::from_bits(self.buf[(r + 1) & self.mask].load(Ordering::Relaxed));
        self.read_pos.store(r.wrapping_add(2), Ordering::Release);
        Some((left, right))
    }
}

/// Stateful linear resampler bridging arbitrary mic sample rates (e.g. 48kHz mono) to virtual
/// cable output sample rates (e.g. 44.1kHz stereo) with zero heap allocations.
struct LinearStereoResampler {
    ratio: f64, // in_rate / out_rate
    frac: f64,
    prev_l: f32,
    prev_r: f32,
}

impl LinearStereoResampler {
    fn new(in_rate: u32, out_rate: u32) -> Self {
        let ratio = if out_rate == 0 {
            1.0
        } else {
            (in_rate as f64) / (out_rate as f64)
        };
        Self {
            ratio,
            frac: 0.0,
            prev_l: 0.0,
            prev_r: 0.0,
        }
    }

    #[inline]
    fn process_frame<F>(&mut self, cur_l: f32, cur_r: f32, mut emit: F)
    where
        F: FnMut(f32, f32),
    {
        if (self.ratio - 1.0).abs() < 1e-6 {
            emit(cur_l, cur_r);
            self.prev_l = cur_l;
            self.prev_r = cur_r;
            return;
        }
        while self.frac < 1.0 {
            let t = self.frac as f32;
            let l = self.prev_l + (cur_l - self.prev_l) * t;
            let r = self.prev_r + (cur_r - self.prev_r) * t;
            emit(l, r);
            self.frac += self.ratio;
        }
        self.frac -= 1.0;
        self.prev_l = cur_l;
        self.prev_r = cur_r;
    }
}

#[inline]
fn soft_clip(x: f32) -> f32 {
    if x > 0.98 {
        0.98 + (x - 0.98).tanh() * 0.02
    } else if x < -0.98 {
        -0.98 + (x + 0.98).tanh() * 0.02
    } else {
        x
    }
}

fn find_cpal_input_device(name: &str) -> Result<rodio::cpal::Device, String> {
    let host = rodio::cpal::default_host();
    let target = name.trim().to_ascii_lowercase();
    let mut partial = None;
    for dev in host
        .input_devices()
        .map_err(|e| format!("Failed to list input devices: {e}"))?
    {
        if let Ok(dn) = dev.name() {
            let dl = dn.trim().to_ascii_lowercase();
            if dl == target {
                return Ok(dev);
            }
            if partial.is_none() && (dl.contains(&target) || target.contains(&dl)) {
                partial = Some(dev);
            }
        }
    }
    partial.ok_or_else(|| format!("Microphone device not found: {name}"))
}

fn find_cpal_output_device(name: &str) -> Result<rodio::cpal::Device, String> {
    let host = rodio::cpal::default_host();
    let target = name.trim().to_ascii_lowercase();
    let mut partial = None;
    for dev in host
        .output_devices()
        .map_err(|e| format!("Failed to list output devices: {e}"))?
    {
        if let Ok(dn) = dev.name() {
            let dl = dn.trim().to_ascii_lowercase();
            if dl == target {
                return Ok(dev);
            }
            if partial.is_none() && (dl.contains(&target) || target.contains(&dl)) {
                partial = Some(dev);
            }
        }
    }
    partial.ok_or_else(|| format!("Virtual cable output not found: {name}"))
}

fn build_mic_passthrough_streams(
    mic_name: &str,
    virtual_render_name: &str,
    gain_atomic: Arc<AtomicU32>,
    level_atomic: Arc<AtomicU32>,
) -> Result<(Stream, Stream), String> {
    let in_dev = find_cpal_input_device(mic_name)?;
    let out_dev = find_cpal_output_device(virtual_render_name)?;

    let in_supported: SupportedStreamConfig = in_dev
        .default_input_config()
        .map_err(|e| format!("Failed to query microphone format: {e}"))?;
    let out_supported: SupportedStreamConfig = out_dev
        .default_output_config()
        .map_err(|e| format!("Failed to query virtual cable format: {e}"))?;

    let in_rate = in_supported.sample_rate().0;
    let out_rate = out_supported.sample_rate().0;
    let in_channels = in_supported.channels().max(1) as usize;
    let out_channels = out_supported.channels().max(1) as usize;

    // Max ~55ms stereo queue to keep voice latency crisp and bounded
    let max_queued = (((out_rate as usize) * 55) / 1000) * 2;
    let ring = Arc::new(StereoRingBuffer::new(32768, max_queued.max(1024)));

    let in_ring = Arc::clone(&ring);
    let out_ring = Arc::clone(&ring);

    let in_cfg: StreamConfig = in_supported.clone().into();
    let out_cfg: StreamConfig = out_supported.clone().into();

    let in_err = |err: rodio::cpal::StreamError| {
        let _ = err;
    };
    let out_err = |err: rodio::cpal::StreamError| {
        let _ = err;
    };

    let mut resampler = LinearStereoResampler::new(in_rate, out_rate);

    let in_stream = match in_supported.sample_format() {
        SampleFormat::F32 => in_dev.build_input_stream(
            &in_cfg,
            move |data: &[f32], _| {
                let gain = f32::from_bits(gain_atomic.load(Ordering::Relaxed)).clamp(0.0, 2.5);
                let mut peak = 0.0_f32;
                for frame in data.chunks_exact(in_channels) {
                    let l = soft_clip(frame[0] * gain);
                    let r = soft_clip(if in_channels > 1 { frame[1] } else { frame[0] } * gain);
                    peak = peak.max(l.abs()).max(r.abs());
                    resampler.process_frame(l, r, |ol, or| in_ring.push_stereo(ol, or));
                }
                let prev = f32::from_bits(level_atomic.load(Ordering::Relaxed));
                let smoothed = if peak > prev { peak } else { prev * 0.82 + peak * 0.18 };
                level_atomic.store(smoothed.clamp(0.0, 1.0).to_bits(), Ordering::Relaxed);
            },
            in_err,
            None,
        ),
        SampleFormat::I16 => in_dev.build_input_stream(
            &in_cfg,
            move |data: &[i16], _| {
                let gain = f32::from_bits(gain_atomic.load(Ordering::Relaxed)).clamp(0.0, 2.5);
                let mut peak = 0.0_f32;
                for frame in data.chunks_exact(in_channels) {
                    let s0 = (frame[0] as f32) / 32768.0;
                    let s1 = if in_channels > 1 {
                        (frame[1] as f32) / 32768.0
                    } else {
                        s0
                    };
                    let l = soft_clip(s0 * gain);
                    let r = soft_clip(s1 * gain);
                    peak = peak.max(l.abs()).max(r.abs());
                    resampler.process_frame(l, r, |ol, or| in_ring.push_stereo(ol, or));
                }
                let prev = f32::from_bits(level_atomic.load(Ordering::Relaxed));
                let smoothed = if peak > prev { peak } else { prev * 0.82 + peak * 0.18 };
                level_atomic.store(smoothed.clamp(0.0, 1.0).to_bits(), Ordering::Relaxed);
            },
            in_err,
            None,
        ),
        SampleFormat::U16 => in_dev.build_input_stream(
            &in_cfg,
            move |data: &[u16], _| {
                let gain = f32::from_bits(gain_atomic.load(Ordering::Relaxed)).clamp(0.0, 2.5);
                let mut peak = 0.0_f32;
                for frame in data.chunks_exact(in_channels) {
                    let s0 = ((frame[0] as f32) - 32768.0) / 32768.0;
                    let s1 = if in_channels > 1 {
                        ((frame[1] as f32) - 32768.0) / 32768.0
                    } else {
                        s0
                    };
                    let l = soft_clip(s0 * gain);
                    let r = soft_clip(s1 * gain);
                    peak = peak.max(l.abs()).max(r.abs());
                    resampler.process_frame(l, r, |ol, or| in_ring.push_stereo(ol, or));
                }
                let prev = f32::from_bits(level_atomic.load(Ordering::Relaxed));
                let smoothed = if peak > prev { peak } else { prev * 0.82 + peak * 0.18 };
                level_atomic.store(smoothed.clamp(0.0, 1.0).to_bits(), Ordering::Relaxed);
            },
            in_err,
            None,
        ),
        other => {
            return Err(format!("Unsupported microphone sample format: {other:?}"));
        }
    }
    .map_err(|e| format!("Failed to open microphone input stream: {e}"))?;

    let out_stream = match out_supported.sample_format() {
        SampleFormat::F32 => out_dev.build_output_stream(
            &out_cfg,
            move |data: &mut [f32], _| {
                for frame in data.chunks_exact_mut(out_channels) {
                    let (l, r) = out_ring.pop_stereo().unwrap_or((0.0, 0.0));
                    if out_channels == 1 {
                        frame[0] = (l + r) * 0.5;
                    } else {
                        frame[0] = l;
                        frame[1] = r;
                        for ch in frame.iter_mut().skip(2) {
                            *ch = 0.0;
                        }
                    }
                }
            },
            out_err,
            None,
        ),
        SampleFormat::I16 => out_dev.build_output_stream(
            &out_cfg,
            move |data: &mut [i16], _| {
                for frame in data.chunks_exact_mut(out_channels) {
                    let (l, r) = out_ring.pop_stereo().unwrap_or((0.0, 0.0));
                    let li = (l.clamp(-1.0, 1.0) * 32767.0) as i16;
                    let ri = (r.clamp(-1.0, 1.0) * 32767.0) as i16;
                    if out_channels == 1 {
                        frame[0] = (((l + r) * 0.5).clamp(-1.0, 1.0) * 32767.0) as i16;
                    } else {
                        frame[0] = li;
                        frame[1] = ri;
                        for ch in frame.iter_mut().skip(2) {
                            *ch = 0;
                        }
                    }
                }
            },
            out_err,
            None,
        ),
        SampleFormat::U16 => out_dev.build_output_stream(
            &out_cfg,
            move |data: &mut [u16], _| {
                for frame in data.chunks_exact_mut(out_channels) {
                    let (l, r) = out_ring.pop_stereo().unwrap_or((0.0, 0.0));
                    let lu = ((l.clamp(-1.0, 1.0) * 32767.0) + 32768.0) as u16;
                    let ru = ((r.clamp(-1.0, 1.0) * 32767.0) + 32768.0) as u16;
                    if out_channels == 1 {
                        frame[0] = ((((l + r) * 0.5).clamp(-1.0, 1.0) * 32767.0) + 32768.0) as u16;
                    } else {
                        frame[0] = lu;
                        frame[1] = ru;
                        for ch in frame.iter_mut().skip(2) {
                            *ch = 32768;
                        }
                    }
                }
            },
            out_err,
            None,
        ),
        other => {
            return Err(format!("Unsupported virtual cable sample format: {other:?}"));
        }
    }
    .map_err(|e| format!("Failed to open virtual cable output stream: {e}"))?;

    out_stream
        .play()
        .map_err(|e| format!("Failed to start virtual cable stream: {e}"))?;
    in_stream
        .play()
        .map_err(|e| format!("Failed to start microphone stream: {e}"))?;

    Ok((in_stream, out_stream))
}

// ============================================================================
// VOICE BRIDGE LIFECYCLE CONTROLLER (THREAD-SAFE HANDLE FOR TAURI STATE)
// ============================================================================

enum BridgeCmd {
    Start {
        mic_name: String,
        virtual_render_name: String,
        reply: Sender<Result<(), String>>,
    },
    Stop {
        reply: Sender<()>,
    },
}

struct BridgeRuntimeMeta {
    active: bool,
    mic_device_name: Option<String>,
    virtual_render_name: Option<String>,
    virtual_capture_name: Option<String>,
    default_mic_switched: bool,
    previous_default_mic: Option<SavedDefaultMic>,
    last_error: Option<String>,
}

pub struct VoiceBridgeController {
    cmd_tx: Sender<BridgeCmd>,
    gain_atomic: Arc<AtomicU32>,
    level_atomic: Arc<AtomicU32>,
    running: Arc<AtomicBool>,
    meta: Mutex<BridgeRuntimeMeta>,
}

impl VoiceBridgeController {
    pub fn spawn() -> Self {
        let (cmd_tx, cmd_rx) = mpsc::channel::<BridgeCmd>();
        let gain_atomic = Arc::new(AtomicU32::new(1.0_f32.to_bits()));
        let level_atomic = Arc::new(AtomicU32::new(0.0_f32.to_bits()));
        let running = Arc::new(AtomicBool::new(false));

        let gain_c = Arc::clone(&gain_atomic);
        let level_c = Arc::clone(&level_atomic);
        let running_c = Arc::clone(&running);

        std::thread::Builder::new()
            .name("numdeck-voice-bridge".into())
            .spawn(move || {
                let mut active_streams: Option<(Stream, Stream)> = None;
                while let Ok(cmd) = cmd_rx.recv() {
                    match cmd {
                        BridgeCmd::Stop { reply } => {
                            drop(active_streams.take());
                            running_c.store(false, Ordering::Relaxed);
                            level_c.store(0.0_f32.to_bits(), Ordering::Relaxed);
                            let _ = reply.send(());
                        }
                        BridgeCmd::Start {
                            mic_name,
                            virtual_render_name,
                            reply,
                        } => {
                            // Always tear down previous streams cleanly first
                            drop(active_streams.take());
                            running_c.store(false, Ordering::Relaxed);
                            level_c.store(0.0_f32.to_bits(), Ordering::Relaxed);

                            match build_mic_passthrough_streams(
                                &mic_name,
                                &virtual_render_name,
                                Arc::clone(&gain_c),
                                Arc::clone(&level_c),
                            ) {
                                Ok(pair) => {
                                    active_streams = Some(pair);
                                    running_c.store(true, Ordering::Relaxed);
                                    let _ = reply.send(Ok(()));
                                }
                                Err(err) => {
                                    let _ = reply.send(Err(err));
                                }
                            }
                        }
                    }
                }
                drop(active_streams.take());
            })
            .expect("Failed to spawn voice bridge thread");

        Self {
            cmd_tx,
            gain_atomic,
            level_atomic,
            running,
            meta: Mutex::new(BridgeRuntimeMeta {
                active: false,
                mic_device_name: None,
                virtual_render_name: None,
                virtual_capture_name: None,
                default_mic_switched: false,
                previous_default_mic: None,
                last_error: None,
            }),
        }
    }

    pub fn is_active(&self) -> bool {
        self.running.load(Ordering::Relaxed)
    }

    pub fn current_mic_level(&self) -> f32 {
        if !self.is_active() {
            return 0.0;
        }
        f32::from_bits(self.level_atomic.load(Ordering::Relaxed))
    }

    fn stop_streams_sync(&self) {
        let (tx, rx) = mpsc::channel();
        if self.cmd_tx.send(BridgeCmd::Stop { reply: tx }).is_ok() {
            let _ = rx.recv_timeout(Duration::from_secs(2));
        }
    }

    /// Synchronizes the Voice Bridge engine & Windows Default Microphone with `SoundboardSettings`.
    /// Restores the original physical microphone cleanly whenever disabled or on shutdown.
    pub fn sync_from_settings(&self, settings: &SoundboardSettings) -> VoiceBridgeStatus {
        self.gain_atomic.store(
            settings.voice_bridge_mic_gain.clamp(0.2, 2.0).to_bits(),
            Ordering::Relaxed,
        );

        let inputs = list_audio_input_devices();
        let outputs = list_audio_output_devices();

        if !settings.voice_bridge_enabled {
            self.stop_and_restore_internal();
            return self.build_status_with_devices(inputs, outputs);
        }

        // Resolve target Virtual Cable render device (`output_device` if virtual, else best stereo virtual output)
        let virtual_render = settings
            .output_device
            .as_deref()
            .filter(|n| is_virtual_audio_device_name(n))
            .and_then(|wanted| {
                outputs
                    .iter()
                    .find(|o| o.name.eq_ignore_ascii_case(wanted))
                    .map(|o| o.name.clone())
            })
            .or_else(|| pick_best_virtual_output(&outputs).map(|o| o.name.clone()));

        let Some(virtual_render_name) = virtual_render else {
            self.stop_and_restore_internal();
            if let Ok(mut m) = self.meta.lock() {
                m.last_error = Some(
                    "No Virtual Audio Cable detected. Click Auto-Install VB-Cable first.".into(),
                );
            }
            return self.build_status_with_devices(inputs, outputs);
        };

        // Resolve matching Virtual Capture microphone (e.g. CABLE Output)
        let virtual_capture = find_matching_virtual_capture(&virtual_render_name, &inputs).cloned();

        // Resolve physical real microphone (strictly excluding virtual cables to prevent feedback loop!)
        let chosen_mic = settings
            .voice_bridge_mic_device
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .and_then(|wanted| {
                inputs
                    .iter()
                    .find(|i| !i.is_virtual && i.name.eq_ignore_ascii_case(wanted))
            })
            .or_else(|| inputs.iter().find(|i| !i.is_virtual && i.is_default))
            .or_else(|| inputs.iter().find(|i| !i.is_virtual))
            .cloned();

        let Some(mic_info) = chosen_mic else {
            self.stop_and_restore_internal();
            if let Ok(mut m) = self.meta.lock() {
                m.last_error = Some(
                    "No physical microphone found. Connect a microphone to enable Voice Bridge."
                        .into(),
                );
            }
            return self.build_status_with_devices(inputs, outputs);
        };

        // Check if streams are already running with exact same mic + virtual cable
        let already_same = self
            .meta
            .lock()
            .map(|m| {
                m.active
                    && self.is_active()
                    && m.mic_device_name.as_deref() == Some(mic_info.name.as_str())
                    && m.virtual_render_name.as_deref() == Some(virtual_render_name.as_str())
            })
            .unwrap_or(false);

        if !already_same {
            let (tx, rx) = mpsc::channel();
            let send_ok = self
                .cmd_tx
                .send(BridgeCmd::Start {
                    mic_name: mic_info.name.clone(),
                    virtual_render_name: virtual_render_name.clone(),
                    reply: tx,
                })
                .is_ok();
            let start_res = if send_ok {
                rx.recv_timeout(Duration::from_secs(4))
                    .unwrap_or_else(|_| Err("Timed out starting Voice Bridge".into()))
            } else {
                Err("Voice Bridge audio thread unavailable".into())
            };

            if let Err(err) = start_res {
                self.stop_and_restore_internal();
                if let Ok(mut m) = self.meta.lock() {
                    m.last_error = Some(err);
                }
                return self.build_status_with_devices(inputs, outputs);
            }
        }

        // Auto-switch Windows Default Recording / Communications Microphone to Virtual Capture
        let mut default_switched = false;
        let mut prev_saved = self
            .meta
            .lock()
            .ok()
            .and_then(|m| m.previous_default_mic.clone());
        let mut warn_err: Option<String> = None;

        if settings.voice_bridge_auto_default_mic {
            if let Some(ref vcap) = virtual_capture {
                // Snapshot current real default mic BEFORE switching (only if it's not already virtual)
                if prev_saved.is_none() {
                    #[cfg(windows)]
                    if let Some((cur_id, cur_name)) = get_default_endpoint_info(eCapture) {
                        if !is_virtual_capture_device_name(&cur_name) {
                            let saved = SavedDefaultMic {
                                device_id: cur_id,
                                device_name: cur_name,
                            };
                            save_restore_mic_file(&saved);
                            prev_saved = Some(saved);
                        }
                    }
                    if prev_saved.is_none() {
                        let saved = SavedDefaultMic {
                            device_id: mic_info.id.clone(),
                            device_name: mic_info.name.clone(),
                        };
                        save_restore_mic_file(&saved);
                        prev_saved = Some(saved);
                    }
                }

                match set_default_audio_endpoint(&vcap.id) {
                    Ok(()) => {
                        default_switched = true;
                    }
                    Err(e) => {
                        warn_err = Some(format!(
                            "Voice Bridge running, but auto-switching Windows Default Mic failed: {e}"
                        ));
                    }
                }
            }
        } else {
            // User unchecked Auto-Default Mic while bridge stays active -> restore original default mic
            if let Some(saved) = prev_saved.take() {
                let _ = set_default_audio_endpoint(&saved.device_id);
                clear_restore_mic_file();
            }
        }

        if let Ok(mut m) = self.meta.lock() {
            m.active = true;
            m.mic_device_name = Some(mic_info.name.clone());
            m.virtual_render_name = Some(virtual_render_name);
            m.virtual_capture_name = virtual_capture.map(|v| v.name);
            m.default_mic_switched = default_switched;
            m.previous_default_mic = prev_saved;
            m.last_error = warn_err;
        }

        // Re-query input devices so `is_default` reflects the freshly switched Windows Default Mic
        let refreshed_inputs = list_audio_input_devices();
        self.build_status_with_devices(refreshed_inputs, outputs)
    }

    fn stop_and_restore_internal(&self) {
        self.stop_streams_sync();
        let prev = if let Ok(mut m) = self.meta.lock() {
            m.active = false;
            m.mic_device_name = None;
            m.virtual_render_name = None;
            m.virtual_capture_name = None;
            m.default_mic_switched = false;
            m.last_error = None;
            m.previous_default_mic.take()
        } else {
            None
        };

        if let Some(saved) = prev.or_else(load_restore_mic_file) {
            let _ = set_default_audio_endpoint(&saved.device_id);
            clear_restore_mic_file();
        }
    }

    /// Stops streams and immediately restores the user's original Windows Default Microphone.
    /// Must be called on `RunEvent::Exit`!
    pub fn shutdown_and_restore(&self) {
        self.stop_and_restore_internal();
    }

    pub fn manual_restore_mic(&self) -> Result<String, String> {
        let prev = self
            .meta
            .lock()
            .ok()
            .and_then(|mut m| {
                m.default_mic_switched = false;
                m.previous_default_mic.take()
            });
        restore_original_default_mic(prev)
    }

    pub fn status(&self) -> VoiceBridgeStatus {
        let inputs = list_audio_input_devices();
        let outputs = list_audio_output_devices();
        self.build_status_with_devices(inputs, outputs)
    }

    fn build_status_with_devices(
        &self,
        input_devices: Vec<AudioInputDeviceInfo>,
        output_devices: Vec<AudioOutputDeviceInfo>,
    ) -> VoiceBridgeStatus {
        let has_virtual_cable = output_devices.iter().any(|d| d.is_virtual)
            && input_devices.iter().any(|d| d.is_virtual);
        let guard = self.meta.lock().ok();
        VoiceBridgeStatus {
            active: self.is_active() && guard.as_ref().map(|m| m.active).unwrap_or(false),
            mic_device_name: guard.as_ref().and_then(|m| m.mic_device_name.clone()),
            virtual_render_name: guard.as_ref().and_then(|m| m.virtual_render_name.clone()),
            virtual_capture_name: guard.as_ref().and_then(|m| m.virtual_capture_name.clone()),
            default_mic_switched: guard.as_ref().map(|m| m.default_mic_switched).unwrap_or(false),
            previous_default_mic_name: guard
                .as_ref()
                .and_then(|m| m.previous_default_mic.as_ref().map(|s| s.device_name.clone())),
            has_virtual_cable,
            mic_level: self.current_mic_level(),
            last_error: guard.as_ref().and_then(|m| m.last_error.clone()),
            input_devices,
            output_devices,
        }
    }
}

// ============================================================================
// 1-CLICK OFFICIAL VB-CABLE DRIVER AUTO-INSTALLER
// ============================================================================

/// Downloads the official VB-Audio Virtual Cable driver pack directly from `vb-audio.com`,
/// extracts it cleanly into a temp directory, runs `VBCABLE_Setup_x64.exe -i -h` elevated
/// (1 Windows UAC prompt), and immediately restores the user's original Default Speaker & Mic
/// so installing VB-Cable never hijacks or mutes desktop audio!
pub async fn install_vb_cable_driver() -> Result<VbCableInstallResult, String> {
    #[cfg(not(windows))]
    {
        return Err("VB-Cable automatic installer is only supported on Windows".into());
    }

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        // 1. Snapshot user's real Default Speaker & Mic BEFORE installing VB-Cable!
        //    (VB-Cable setup often switches default playback/recording to CABLE Input/Output!)
        let pre_speaker = get_default_endpoint_info(eRender);
        let pre_mic = get_default_endpoint_info(eCapture);

        // 2. Resolve latest official download link from vb-audio.com/Cable/
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(45))
            .user_agent("NumDeckWann/0.1")
            .build()
            .map_err(|e| format!("HTTP client error: {e}"))?;

        let zip_url = match client.get("https://vb-audio.com/Cable/").send().await {
            Ok(resp) if resp.status().is_success() => {
                let html = resp.text().await.unwrap_or_default();
                parse_vbcable_zip_url_from_html(&html)
                    .unwrap_or_else(|| DEFAULT_VBCABLE_ZIP_FALLBACK.to_string())
            }
            _ => DEFAULT_VBCABLE_ZIP_FALLBACK.to_string(),
        };

        // 3. Download official VB-Cable zip
        let zip_bytes = client
            .get(&zip_url)
            .send()
            .await
            .map_err(|e| format!("Failed to download VB-Cable from vb-audio.com: {e}"))?
            .error_for_status()
            .map_err(|e| format!("VB-Cable download HTTP error: {e}"))?
            .bytes()
            .await
            .map_err(|e| format!("Failed to read VB-Cable zip bytes: {e}"))?;

        if zip_bytes.len() < 4 || &zip_bytes[0..2] != b"PK" {
            return Err("Downloaded VB-Cable package is invalid or corrupted".into());
        }

        // 4. Write & extract into %TEMP%\NumDeck_VBCable\
        let work_dir = std::env::temp_dir().join("NumDeck_VBCable");
        let extract_dir = work_dir.join("extracted");
        let zip_path = work_dir.join("vbcable.zip");
        let _ = std::fs::remove_dir_all(&work_dir);
        std::fs::create_dir_all(&extract_dir)
            .map_err(|e| format!("Failed to create temp directory: {e}"))?;
        std::fs::write(&zip_path, &zip_bytes)
            .map_err(|e| format!("Failed to save VB-Cable zip: {e}"))?;

        let zip_str = zip_path.to_string_lossy().replace('\'', "''");
        let ext_str = extract_dir.to_string_lossy().replace('\'', "''");
        let ps_cmd = format!(
            "Expand-Archive -LiteralPath '{zip_str}' -DestinationPath '{ext_str}' -Force"
        );

        let extract_status = tokio::task::spawn_blocking(move || {
            std::process::Command::new("powershell")
                .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &ps_cmd])
                .creation_flags(CREATE_NO_WINDOW)
                .status()
        })
        .await
        .map_err(|e| format!("Extract task error: {e}"))?
        .map_err(|e| format!("Failed to extract VB-Cable zip: {e}"))?;

        if !extract_status.success() {
            return Err("Failed to extract VB-Cable driver archive".into());
        }

        // Locate VBCABLE_Setup_x64.exe (preferred on 64-bit Windows) or VBCABLE_Setup.exe
        let setup_exe = find_setup_exe(&extract_dir).ok_or_else(|| {
            "VBCABLE_Setup_x64.exe not found inside extracted archive".to_string()
        })?;

        // 5. Run VBCABLE_Setup_x64.exe -i -h elevated via ShellExecuteExW ("runas") & wait
        let setup_exe_c = setup_exe.clone();
        let exec_res = tokio::task::spawn_blocking(move || run_elevated_setup(&setup_exe_c))
            .await
            .map_err(|e| format!("Installer task failed: {e}"))?;

        // Cleanup temporary extracted files regardless of outcome
        let _ = std::fs::remove_dir_all(&work_dir);

        exec_res?;

        // 6. Wait briefly for Windows audio PnP enumeration, then restore user's real Speaker & Mic!
        tokio::time::sleep(Duration::from_millis(1400)).await;
        if let Some((ref spk_id, ref spk_name)) = pre_speaker {
            if !is_virtual_audio_device_name(spk_name) {
                let _ = set_default_audio_endpoint(spk_id);
            }
        }
        if let Some((ref mic_id, ref mic_name)) = pre_mic {
            if !is_virtual_capture_device_name(mic_name) {
                let _ = set_default_audio_endpoint(mic_id);
            }
        }

        // 7. Re-enumerate audio devices to check if VB-Cable appeared immediately
        let outputs = list_audio_output_devices();
        let inputs = list_audio_input_devices();
        let detected_render = pick_best_virtual_output(&outputs).map(|o| o.name.clone());
        let detected_capture = detected_render
            .as_deref()
            .and_then(|rn| find_matching_virtual_capture(rn, &inputs))
            .map(|c| c.name.clone())
            .or_else(|| inputs.iter().find(|i| i.is_virtual).map(|i| i.name.clone()));

        let virtual_cable_detected = detected_render.is_some() && detected_capture.is_some();
        let reboot_recommended = !virtual_cable_detected;

        let message = if virtual_cable_detected {
            format!(
                "VB-Cable installed & ready ({})! Your original speakers were preserved.",
                detected_render.as_deref().unwrap_or("CABLE Input")
            )
        } else {
            "VB-Cable installer finished. Please restart Windows once so Windows finishes activating the virtual audio driver.".into()
        };

        Ok(VbCableInstallResult {
            installed: true,
            virtual_cable_detected,
            detected_render_name: detected_render,
            detected_capture_name: detected_capture,
            reboot_recommended,
            message,
        })
    }
}

#[cfg(windows)]
fn find_setup_exe(dir: &std::path::Path) -> Option<PathBuf> {
    let direct_x64 = dir.join("VBCABLE_Setup_x64.exe");
    if direct_x64.exists() {
        return Some(direct_x64);
    }
    let direct_32 = dir.join("VBCABLE_Setup.exe");
    if direct_32.exists() {
        return Some(direct_32);
    }
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                if let Some(found) = find_setup_exe(&p) {
                    return Some(found);
                }
            } else if let Some(name) = p.file_name().and_then(|n| n.to_str()) {
                if name.eq_ignore_ascii_case("VBCABLE_Setup_x64.exe") {
                    return Some(p);
                }
            }
        }
    }
    None
}

#[cfg(windows)]
fn run_elevated_setup(setup_exe: &std::path::Path) -> Result<(), String> {
    let verb: Vec<u16> = "runas\0".encode_utf16().collect();
    let file: Vec<u16> = setup_exe
        .to_string_lossy()
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();
    // `-i -h` tells VBCABLE_Setup_x64.exe to install silently & hide its finish dialog
    let params: Vec<u16> = "-i -h\0".encode_utf16().collect();
    let dir: Vec<u16> = setup_exe
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default()
        .encode_utf16()
        .chain(std::iter::once(0))
        .collect();

    unsafe {
        let mut sei = SHELLEXECUTEINFOW {
            cbSize: std::mem::size_of::<SHELLEXECUTEINFOW>() as u32,
            fMask: SEE_MASK_NOCLOSEPROCESS,
            hwnd: HWND(std::ptr::null_mut()),
            lpVerb: PCWSTR(verb.as_ptr()),
            lpFile: PCWSTR(file.as_ptr()),
            lpParameters: PCWSTR(params.as_ptr()),
            lpDirectory: PCWSTR(dir.as_ptr()),
            nShow: SW_SHOWNORMAL.0,
            ..Default::default()
        };

        ShellExecuteExW(&mut sei).map_err(|e| {
            format!("VB-Cable installation was cancelled or UAC denied ({e})")
        })?;

        if !sei.hProcess.is_invalid() {
            // Wait up to 90s for VBCABLE_Setup_x64.exe to finish driver registration
            let _ = WaitForSingleObject(sei.hProcess, 90_000);
            let _ = CloseHandle(sei.hProcess);
        } else {
            let _ = INFINITE;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pairs_virtual_cable_render_and_capture_endpoints_accurately() {
        let captures = vec![
            AudioInputDeviceInfo {
                id: "mic-1".into(),
                name: "Microphone (HyperX SoloCast)".into(),
                is_default: true,
                is_virtual: false,
            },
            AudioInputDeviceInfo {
                id: "vbc-out".into(),
                name: "CABLE Output (VB-Audio Virtual Cable)".into(),
                is_default: false,
                is_virtual: true,
            },
            AudioInputDeviceInfo {
                id: "vm-aux".into(),
                name: "VoiceMeeter Aux Output (VB-Audio VoiceMeeter AUX VAIO)".into(),
                is_default: false,
                is_virtual: true,
            },
        ];

        let m1 = find_matching_virtual_capture("CABLE Input (VB-Audio Virtual Cable)", &captures);
        assert_eq!(m1.map(|c| c.id.as_str()), Some("vbc-out"));

        let m2 = find_matching_virtual_capture(
            "VoiceMeeter Aux Input (VB-Audio VoiceMeeter AUX VAIO)",
            &captures,
        );
        assert_eq!(m2.map(|c| c.id.as_str()), Some("vm-aux"));
    }

    #[test]
    fn parses_latest_vbcable_zip_url_from_official_html() {
        let html = r#"
            <a href="https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack43.zip">Old</a>
            <a href="https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack46.zip">Latest</a>
        "#;
        assert_eq!(
            parse_vbcable_zip_url_from_html(html).as_deref(),
            Some("https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack46.zip")
        );
    }

    #[test]
    fn ring_buffer_and_resampler_bridge_48k_to_44k1_without_dropping_or_nan() {
        let ring = StereoRingBuffer::new(4096, 2048);
        let mut resampler = LinearStereoResampler::new(48000, 44100);
        let mut produced = 0usize;
        for i in 0..480 {
            let s = ((i as f32) * 0.05).sin() * 0.5;
            resampler.process_frame(s, -s, |l, r| {
                assert!(l.is_finite() && r.is_finite());
                ring.push_stereo(l, r);
                produced += 1;
            });
        }
        // 480 frames @ 48kHz -> ~441 frames @ 44.1kHz
        assert!((438..=444).contains(&produced), "produced={produced}");
        let mut popped = 0usize;
        while ring.pop_stereo().is_some() {
            popped += 1;
        }
        assert_eq!(popped, produced);
    }

    #[test]
    fn enumerates_real_windows_input_microphones_without_panicking() {
        let mics = list_audio_input_devices();
        for m in &mics {
            assert!(!m.id.is_empty());
            assert!(!m.name.is_empty());
        }
    }
}

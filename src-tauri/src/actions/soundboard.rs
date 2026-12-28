use crate::config::schema::SoundboardSettings;
use rodio::cpal::traits::{DeviceTrait, HostTrait};
use rodio::source::{SineWave, Source};
use rodio::{Decoder, OutputStream, OutputStreamHandle, Sink};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::io::Cursor;
use std::sync::mpsc::{self, Sender};
use std::sync::Arc;
use std::time::Duration;

pub const LOCAL_DEFAULT_OVERRIDE: &str = "__default__";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AudioOutputDeviceInfo {
    pub name: String,
    pub is_default: bool,
    pub is_virtual: bool,
}

/// Heuristic detector for virtual audio cables / virtual microphone routers commonly used
/// to route Soundboard SFX into Discord, OBS, or Game Voice Chat.
pub fn is_virtual_audio_device_name(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    lower.contains("vb-audio")
        || lower.contains("cable input")
        || lower.contains("cable-a")
        || lower.contains("cable-b")
        || lower.contains("voicemeeter")
        || lower.contains("virtual audio")
        || lower.contains("virtual cable")
        || lower.contains("wave link")
        || lower.contains("steelseries sonar")
        || lower.contains("vac ")
        || lower.contains("line 1 (virtual")
        || lower.contains("blackhole")
}

/// Priority rank for auto-selecting virtual audio cables:
/// prefers standard 2-channel `CABLE Input` over secondary `CABLE In 16ch` (VB-Cable Pack 46+).
pub fn virtual_cable_priority(name: &str) -> u8 {
    if !is_virtual_audio_device_name(name) {
        return 0;
    }
    let lower = name.to_ascii_lowercase();
    if lower.contains("16ch") {
        return 1;
    }
    if lower.contains("cable input") {
        return 3;
    }
    2
}

/// Picks the best available virtual audio cable output device from an enumerated list.
pub fn pick_best_virtual_output(devices: &[AudioOutputDeviceInfo]) -> Option<&AudioOutputDeviceInfo> {
    devices
        .iter()
        .filter(|d| d.is_virtual)
        .max_by_key(|d| virtual_cable_priority(&d.name))
}

/// Enumerates all active Windows playback output devices via CPAL/WASAPI, flagging the
/// current Windows Default device and any Virtual Audio Cable / Virtual Mic devices.
pub fn list_audio_output_devices() -> Vec<AudioOutputDeviceInfo> {
    let host = rodio::cpal::default_host();
    let default_name = host
        .default_output_device()
        .and_then(|d| d.name().ok());

    let mut devices = Vec::new();
    let mut seen = std::collections::HashSet::new();

    if let Ok(iter) = host.output_devices() {
        for dev in iter {
            if let Ok(name) = dev.name() {
                let trimmed = name.trim().to_string();
                if trimmed.is_empty() || !seen.insert(trimmed.to_ascii_lowercase()) {
                    continue;
                }
                let is_default = default_name
                    .as_deref()
                    .map(|dn| dn.eq_ignore_ascii_case(&trimmed))
                    .unwrap_or(false);
                let is_virtual = is_virtual_audio_device_name(&trimmed);
                devices.push(AudioOutputDeviceInfo {
                    name: trimmed,
                    is_default,
                    is_virtual,
                });
            }
        }
    }

    // Sort: Default first, then highest-priority Virtual Cable (`CABLE Input` before `CABLE In 16ch`), then alphabetical
    devices.sort_by(|a, b| {
        b.is_default
            .cmp(&a.is_default)
            .then_with(|| virtual_cable_priority(&b.name).cmp(&virtual_cable_priority(&a.name)))
            .then_with(|| a.name.to_ascii_lowercase().cmp(&b.name.to_ascii_lowercase()))
    });
    devices
}

fn open_output_stream_for(device_name: Option<&str>) -> Result<(OutputStream, OutputStreamHandle), String> {
    let normalized = device_name
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != LOCAL_DEFAULT_OVERRIDE);

    let Some(target_name) = normalized else {
        return OutputStream::try_default()
            .map_err(|e| format!("Failed to open default audio output: {e}"));
    };

    let host = rodio::cpal::default_host();
    let devices = host
        .output_devices()
        .map_err(|e| format!("Failed to enumerate audio devices: {e}"))?;

    let mut matched = None;
    let mut fallback_partial = None;
    let target_lower = target_name.to_ascii_lowercase();

    for dev in devices {
        if let Ok(name) = dev.name() {
            let trimmed = name.trim();
            if trimmed.eq_ignore_ascii_case(target_name) {
                matched = Some(dev);
                break;
            }
            if fallback_partial.is_none() && trimmed.to_ascii_lowercase().contains(&target_lower) {
                fallback_partial = Some(dev);
            }
        }
    }

    let device = matched
        .or(fallback_partial)
        .ok_or_else(|| format!("Audio output device not found: {target_name}"))?;

    OutputStream::try_from_device(&device)
        .map_err(|e| format!("Failed to open audio output '{target_name}': {e}"))
}

/// Resolves the exact list of `(device_name_opt, effective_volume)` playback routes for a clip
/// without creating duplicate echo when primary and monitor point to the same physical device.
pub fn resolve_playback_routes(
    base_volume: f32,
    key_override: Option<&str>,
    settings: &SoundboardSettings,
    default_device_name: Option<&str>,
) -> Vec<(Option<String>, f32)> {
    let base_vol = base_volume.clamp(0.0, 2.0);
    let override_clean = key_override.map(str::trim).filter(|s| !s.is_empty());

    // Explicit local-default-only override skips virtual routing and monitor duplication
    if override_clean == Some(LOCAL_DEFAULT_OVERRIDE) {
        return vec![(None, base_vol)];
    }

    let primary: Option<String> = override_clean
        .map(|s| s.to_string())
        .or_else(|| {
            settings
                .output_device
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty() && *s != LOCAL_DEFAULT_OVERRIDE)
                .map(|s| s.to_string())
        });

    let mut routes = vec![(primary.clone(), base_vol)];

    if settings.monitor_enabled {
        let monitor: Option<String> = settings
            .monitor_device
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty() && *s != LOCAL_DEFAULT_OVERRIDE)
            .map(|s| s.to_string());

        let resolved_primary = primary.as_deref().or(default_device_name);
        let resolved_monitor = monitor.as_deref().or(default_device_name);

        let same_target = match (resolved_primary, resolved_monitor) {
            (Some(a), Some(b)) => a.eq_ignore_ascii_case(b),
            (None, None) => true,
            _ => false,
        };

        if !same_target {
            let mon_vol = (base_vol * settings.monitor_volume.clamp(0.0, 1.5)).clamp(0.0, 2.0);
            if mon_vol > 0.005 {
                routes.push((monitor, mon_vol));
            }
        }
    }

    routes
}

enum SoundCmd {
    PlayBytes {
        bytes: Arc<[u8]>,
        routes: Vec<(Option<String>, f32)>,
        stop_previous: bool,
    },
    PlayTestChime {
        routes: Vec<(Option<String>, f32)>,
    },
    StopAll,
}

#[derive(Clone)]
pub struct SoundboardHandle {
    tx: Sender<SoundCmd>,
}

impl SoundboardHandle {
    pub fn spawn() -> Self {
        let (tx, rx) = mpsc::channel::<SoundCmd>();
        std::thread::Builder::new()
            .name("numdeck-soundboard".into())
            .spawn(move || {
                // Lazily cached OutputStreams keyed by normalized device name ("" = default)
                let mut streams: HashMap<String, (OutputStream, OutputStreamHandle)> = HashMap::new();
                let mut active_sinks: Vec<Sink> = Vec::new();

                while let Ok(cmd) = rx.recv() {
                    active_sinks.retain(|s| !s.empty());

                    match cmd {
                        SoundCmd::StopAll => {
                            for sink in active_sinks.drain(..) {
                                sink.stop();
                            }
                        }
                        SoundCmd::PlayBytes {
                            bytes,
                            routes,
                            stop_previous,
                        } => {
                            if stop_previous {
                                for sink in active_sinks.drain(..) {
                                    sink.stop();
                                }
                            }

                            // Keep stream cache bounded so unplugged devices don't accumulate
                            if streams.len() > 4 {
                                let wanted: std::collections::HashSet<String> = routes
                                    .iter()
                                    .map(|(d, _)| d.as_deref().unwrap_or("").to_ascii_lowercase())
                                    .collect();
                                streams.retain(|k, _| wanted.contains(k));
                            }

                            for (dev_opt, vol) in routes {
                                let key = dev_opt.as_deref().unwrap_or("").to_ascii_lowercase();
                                if !streams.contains_key(&key) {
                                    if let Ok(pair) = open_output_stream_for(dev_opt.as_deref()) {
                                        streams.insert(key.clone(), pair);
                                    } else if dev_opt.is_some() {
                                        // Fallback gracefully to default output if target device was disconnected
                                        if !streams.contains_key("") {
                                            if let Ok(pair) = open_output_stream_for(None) {
                                                streams.insert(String::new(), pair);
                                            }
                                        }
                                    }
                                }

                                let handle = streams
                                    .get(&key)
                                    .or_else(|| streams.get(""))
                                    .map(|(_, h)| h);

                                let Some(handle) = handle else {
                                    continue;
                                };

                                let cursor = Cursor::new(Arc::clone(&bytes));
                                let Ok(source) = Decoder::new(cursor) else {
                                    continue;
                                };

                                if let Ok(sink) = Sink::try_new(handle) {
                                    sink.set_volume(vol.clamp(0.0, 2.0));
                                    sink.append(source);
                                    active_sinks.push(sink);
                                }
                            }
                        }
                        SoundCmd::PlayTestChime { routes } => {
                            for (dev_opt, vol) in routes {
                                let key = dev_opt.as_deref().unwrap_or("").to_ascii_lowercase();
                                if !streams.contains_key(&key) {
                                    if let Ok(pair) = open_output_stream_for(dev_opt.as_deref()) {
                                        streams.insert(key.clone(), pair);
                                    }
                                }
                                let Some((_, handle)) = streams.get(&key) else {
                                    continue;
                                };
                                if let Ok(sink) = Sink::try_new(handle) {
                                    let gain = (0.16 * vol).clamp(0.02, 0.35);
                                    let note1 = SineWave::new(587.33)
                                        .take_duration(Duration::from_millis(120))
                                        .amplify(gain);
                                    let note2 = SineWave::new(880.0)
                                        .take_duration(Duration::from_millis(180))
                                        .amplify(gain);
                                    sink.append(note1);
                                    sink.append(note2);
                                    active_sinks.push(sink);
                                }
                            }
                        }
                    }
                }
            })
            .expect("Failed to spawn soundboard thread");

        Self { tx }
    }

    pub fn play(
        &self,
        file_path: String,
        volume: f32,
        stop_previous: bool,
        key_output_override: Option<&str>,
        settings: &SoundboardSettings,
    ) -> Result<(), String> {
        if file_path.trim().is_empty() {
            return Err("Audio clip file not selected".into());
        }
        if !std::path::Path::new(&file_path).exists() {
            return Err(format!("Audio file not found: {file_path}"));
        }
        let raw_bytes =
            std::fs::read(&file_path).map_err(|e| format!("Failed to read audio file: {e}"))?;
        let default_name = rodio::cpal::default_host()
            .default_output_device()
            .and_then(|d| d.name().ok());
        let routes = resolve_playback_routes(
            volume,
            key_output_override,
            settings,
            default_name.as_deref(),
        );
        self.tx
            .send(SoundCmd::PlayBytes {
                bytes: Arc::from(raw_bytes),
                routes,
                stop_previous,
            })
            .map_err(|e| format!("Soundboard error: {e}"))
    }

    pub fn play_test_chime(&self, settings: &SoundboardSettings) -> Result<String, String> {
        let default_name = rodio::cpal::default_host()
            .default_output_device()
            .and_then(|d| d.name().ok());
        let routes = resolve_playback_routes(1.0, None, settings, default_name.as_deref());
        let route_labels: Vec<String> = routes
            .iter()
            .map(|(dev, _)| {
                dev.clone()
                    .unwrap_or_else(|| default_name.clone().unwrap_or_else(|| "Default Speaker".into()))
            })
            .collect();
        self.tx
            .send(SoundCmd::PlayTestChime { routes })
            .map_err(|e| format!("Soundboard test error: {e}"))?;
        Ok(route_labels.join(" + "))
    }

    pub fn stop_all(&self) {
        let _ = self.tx.send(SoundCmd::StopAll);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_virtual_audio_cable_and_mixer_devices() {
        assert!(is_virtual_audio_device_name(
            "CABLE Input (VB-Audio Virtual Cable)"
        ));
        assert!(is_virtual_audio_device_name(
            "VoiceMeeter Input (VB-Audio VoiceMeeter VAIO)"
        ));
        assert!(is_virtual_audio_device_name("SteelSeries Sonar - Aux"));
        assert!(!is_virtual_audio_device_name(
            "Speakers (Realtek(R) Audio)"
        ));
        assert!(!is_virtual_audio_device_name("Headphones (HyperX Cloud II)"));

        // Standard stereo CABLE Input must beat VB-Cable Pack 46's secondary CABLE In 16ch
        let list = vec![
            AudioOutputDeviceInfo {
                name: "CABLE In 16ch (VB-Audio Virtual Cable)".into(),
                is_default: false,
                is_virtual: true,
            },
            AudioOutputDeviceInfo {
                name: "CABLE Input (VB-Audio Virtual Cable)".into(),
                is_default: false,
                is_virtual: true,
            },
        ];
        assert_eq!(
            pick_best_virtual_output(&list).map(|d| d.name.as_str()),
            Some("CABLE Input (VB-Audio Virtual Cable)")
        );
    }

    #[test]
    fn resolves_single_and_dual_monitor_routes_without_echo_duplication() {
        let default_speaker = Some("Headphones (HyperX)");

        // 1. Default primary + default monitor => single route (no echo!)
        let default_cfg = SoundboardSettings::default();
        let r1 = resolve_playback_routes(0.8, None, &default_cfg, default_speaker);
        assert_eq!(r1.len(), 1);
        assert_eq!(r1[0].0, None);

        // 2. Virtual Cable primary + monitor enabled on Default Headphones => 2 routes
        let routed_cfg = SoundboardSettings {
            output_device: Some("CABLE Input (VB-Audio Virtual Cable)".into()),
            monitor_enabled: true,
            monitor_device: None,
            monitor_volume: 0.75,
            ..Default::default()
        };
        let r2 = resolve_playback_routes(1.0, None, &routed_cfg, default_speaker);
        assert_eq!(r2.len(), 2);
        assert_eq!(
            r2[0].0.as_deref(),
            Some("CABLE Input (VB-Audio Virtual Cable)")
        );
        assert!((r2[0].1 - 1.0).abs() < 0.001);
        assert_eq!(r2[1].0, None);
        assert!((r2[1].1 - 0.75).abs() < 0.001);

        // 3. Explicit per-key local-only override bypasses virtual mic
        let r3 = resolve_playback_routes(
            0.9,
            Some(LOCAL_DEFAULT_OVERRIDE),
            &routed_cfg,
            default_speaker,
        );
        assert_eq!(r3.len(), 1);
        assert_eq!(r3[0].0, None);

        // 4. Primary explicitly set to same name as Windows default + monitor=None => single route
        let same_cfg = SoundboardSettings {
            output_device: Some("Headphones (HyperX)".into()),
            monitor_enabled: true,
            monitor_device: None,
            monitor_volume: 0.85,
            ..Default::default()
        };
        let r4 = resolve_playback_routes(0.8, None, &same_cfg, default_speaker);
        assert_eq!(r4.len(), 1);
    }

    #[test]
    fn enumerates_windows_audio_output_devices() {
        let list = list_audio_output_devices();
        // Should never panic; on standard Windows machines at least 0+ devices returned cleanly
        for dev in &list {
            assert!(!dev.name.is_empty());
        }
    }
}

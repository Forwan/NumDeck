pub mod schema;

use schema::*;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

pub fn config_dir() -> PathBuf {
    let base = dirs::config_dir().unwrap_or_else(|| PathBuf::from("."));
    base.join("NumDeck")
}

pub fn config_path() -> PathBuf {
    config_dir().join("config.json")
}

pub fn icons_dir() -> PathBuf {
    config_dir().join("icons")
}

pub fn load_config() -> AppConfig {
    let path = config_path();
    match load_config_from(&path) {
        Ok(cfg) => cfg,
        Err(_) => {
            if path.exists() {
                let _ = fs::copy(&path, path.with_extension("json.bak"));
            }
            let starter = default_starter_config();
            let _ = save_config_to(&starter, &path);
            starter
        }
    }
}

pub fn load_config_from(path: &Path) -> Result<AppConfig, String> {
    let raw = fs::read_to_string(path).map_err(|e| e.to_string())?;
    let trimmed = raw.trim_start_matches('\u{feff}');
    let mut cfg: AppConfig = serde_json::from_str(trimmed).map_err(|e| e.to_string())?;
    ensure_valid_config(&mut cfg);
    Ok(cfg)
}

pub fn save_config(cfg: &AppConfig) -> Result<(), String> {
    save_config_to(cfg, &config_path())
}

pub fn save_config_to(cfg: &AppConfig, path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Gagal membuat folder konfigurasi: {e}"))?;
    }
    let json = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("Gagal serialisasi konfigurasi: {e}"))?;
    let tmp_path = path.with_extension("json.tmp");
    fs::write(&tmp_path, json).map_err(|e| format!("Gagal menulis file sementara: {e}"))?;
    // On Windows fs::rename fails if target exists in some cases; handle replace safely.
    if path.exists() {
        let _ = fs::remove_file(path);
    }
    fs::rename(&tmp_path, path).map_err(|e| format!("Gagal menyimpan config.json: {e}"))?;
    Ok(())
}

pub fn export_profile_template(profile: &Profile, path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Gagal membuat folder: {e}"))?;
    }
    let tpl = ProfileTemplateFile {
        kind: "numdeck_profile_template".to_string(),
        version: CONFIG_VERSION,
        profile: profile.clone(),
    };
    let json = serde_json::to_string_pretty(&tpl)
        .map_err(|e| format!("Gagal serialisasi template: {e}"))?;
    fs::write(path, json).map_err(|e| format!("Gagal menyimpan file template: {e}"))?;
    Ok(())
}

/// Imports either a `ProfileTemplateFile`, a bare `Profile`, or all profiles from a full `AppConfig`.
/// Fresh profile IDs are assigned so existing profiles are never overwritten.
pub fn import_profile_templates_from(path: &Path) -> Result<Vec<Profile>, String> {
    let raw = fs::read_to_string(path).map_err(|e| format!("Gagal membaca file template: {e}"))?;
    let trimmed = raw.trim_start_matches('\u{feff}');

    let mut imported: Vec<Profile> = if let Ok(tpl) = serde_json::from_str::<ProfileTemplateFile>(trimmed) {
        vec![tpl.profile]
    } else if let Ok(prof) = serde_json::from_str::<Profile>(trimmed) {
        vec![prof]
    } else if let Ok(full_cfg) = serde_json::from_str::<AppConfig>(trimmed) {
        full_cfg.profiles
    } else {
        return Err("Format file template tidak dikenali (harus file template atau konfigurasi NumDeck JSON)".into());
    };

    if imported.is_empty() {
        return Err("File template tidak berisi profil".into());
    }

    for p in &mut imported {
        p.id = format!("profile-{}", uuid::Uuid::new_v4().simple());
        if p.pages.is_empty() {
            p.pages.push(DeckPage {
                id: uuid::Uuid::new_v4().to_string(),
                name: "Page 1".into(),
                bindings: HashMap::new(),
            });
        }
    }
    Ok(imported)
}

pub fn ensure_valid_config(cfg: &mut AppConfig) {
    if cfg.profiles.is_empty() {
        *cfg = default_starter_config();
        return;
    }
    for profile in &mut cfg.profiles {
        if profile.pages.is_empty() {
            profile.pages.push(DeckPage {
                id: uuid::Uuid::new_v4().to_string(),
                name: "Page 1".into(),
                bindings: HashMap::new(),
            });
        }
    }
    if !matches!(cfg.settings.language.as_str(), "en" | "id") {
        cfg.settings.language = "en".to_string();
    }
    if !cfg.profiles.iter().any(|p| p.id == cfg.default_profile_id) {
        cfg.default_profile_id = cfg.profiles[0].id.clone();
    }
    if !cfg.settings.hud.opacity.is_finite() {
        cfg.settings.hud.opacity = 0.92;
    } else {
        cfg.settings.hud.opacity = cfg.settings.hud.opacity.clamp(0.10, 1.0);
    }
    if cfg.settings.mobile.port < 1024 {
        cfg.settings.mobile.port = default_mobile_port();
    }
    if cfg.settings.mobile.token.trim().len() < 6 {
        cfg.settings.mobile.token = generate_mobile_token();
    }
}

fn make_key(
    label: &str,
    lucide: &str,
    bg: &str,
    accent: &str,
    action: Action,
    repeat_on_hold: bool,
) -> KeyBinding {
    KeyBinding {
        label: label.to_string(),
        show_label: true,
        icon: KeyIcon::Lucide {
            name: lucide.to_string(),
        },
        bg_color: bg.to_string(),
        accent_color: accent.to_string(),
        text_color: "#f4f4f5".to_string(),
        action,
        repeat_on_hold,
    }
}

pub fn default_starter_config() -> AppConfig {
    let default_profile_id = "profile-default".to_string();
    let apps_folder_id = "folder-apps".to_string();
    let coding_profile_id = "profile-coding".to_string();

    // Starter Page 1: Daily Control Deck
    let mut page1_bindings = HashMap::new();
    page1_bindings.insert(
        NumpadKey::Divide,
        make_key(
            "Apps",
            "Folder",
            "#1c2233",
            "#fbbf24",
            Action::OpenFolder {
                folder_id: apps_folder_id.clone(),
            },
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Multiply,
        make_key(
            "Mute Mic",
            "Mic",
            "#251923",
            "#f43f5e",
            Action::AudioControl {
                command: AudioCommand::ToggleMicMute,
                step: None,
                value: None,
                target: AudioTarget::Master,
            },
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Subtract,
        make_key(
            "Vol -",
            "Volume1",
            "#172230",
            "#38bdf8",
            Action::AudioControl {
                command: AudioCommand::VolumeDown,
                step: Some(4),
                value: None,
                target: AudioTarget::MixerActive,
            },
            true,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Add,
        make_key(
            "Vol +",
            "Volume2",
            "#172536",
            "#0ea5e9",
            Action::AudioControl {
                command: AudioCommand::VolumeUp,
                step: Some(4),
                value: None,
                target: AudioTarget::MixerActive,
            },
            true,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Num7,
        make_key(
            "Prev",
            "SkipBack",
            "#1b1d30",
            "#818cf8",
            Action::MediaControl {
                command: MediaCommand::Previous,
            },
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Num8,
        make_key(
            "Play/Pause",
            "Play",
            "#1d1f38",
            "#6366f1",
            Action::MediaControl {
                command: MediaCommand::PlayPause,
            },
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Num9,
        make_key(
            "Next",
            "SkipForward",
            "#1b1d30",
            "#818cf8",
            Action::MediaControl {
                command: MediaCommand::Next,
            },
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Num4,
        make_key(
            "Screenshot",
            "Camera",
            "#162726",
            "#10b981",
            Action::SystemPower {
                command: SystemPowerCommand::Screenshot,
            },
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Num5,
        make_key(
            "Terminal",
            "Terminal",
            "#18202c",
            "#22d3ee",
            Action::OpenApp {
                path: "wt.exe".into(),
                args: vec![],
                working_dir: None,
            },
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Num6,
        make_key(
            "Mute Spk",
            "VolumeX",
            "#271c22",
            "#fb7185",
            Action::AudioControl {
                command: AudioCommand::ToggleSpeakerMute,
                step: None,
                value: None,
                target: AudioTarget::MixerActive,
            },
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Num1,
        make_key(
            "Overlay",
            "Monitor",
            "#1f1b33",
            "#a855f7",
            Action::ToggleHud,
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Num2,
        make_key(
            "Desktop",
            "AppWindow",
            "#182230",
            "#60a5fa",
            Action::SystemPower {
                command: SystemPowerCommand::ShowDesktop,
            },
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Num3,
        make_key(
            "Lock PC",
            "Lock",
            "#291d19",
            "#f59e0b",
            Action::SystemPower {
                command: SystemPowerCommand::Lock,
            },
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Num0,
        make_key(
            "Page 2 →",
            "ArrowRightCircle",
            "#19232e",
            "#34d399",
            Action::SwitchPage {
                target: PageTarget::Next,
            },
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Decimal,
        make_key(
            "Stop SFX",
            "Square",
            "#261a20",
            "#f43f5e",
            Action::StopAllSounds,
            false,
        ),
    );
    page1_bindings.insert(
        NumpadKey::Enter,
        make_key(
            "Calculator",
            "Calculator",
            "#17262e",
            "#2dd4bf",
            Action::OpenApp {
                path: "calc.exe".into(),
                args: vec![],
                working_dir: None,
            },
            false,
        ),
    );

    // Starter Page 2: Streaming & OBS Studio
    let mut page2_bindings = HashMap::new();
    page2_bindings.insert(
        NumpadKey::Num0,
        make_key(
            "← Page 1",
            "ArrowLeftCircle",
            "#19232e",
            "#38bdf8",
            Action::SwitchPage {
                target: PageTarget::Previous,
            },
            false,
        ),
    );
    page2_bindings.insert(
        NumpadKey::Num7,
        make_key(
            "OBS Rec",
            "ObsStudio",
            "#2a171c",
            "#ef4444",
            Action::ObsAction {
                command: ObsCommand::ToggleRecord,
            },
            false,
        ),
    );
    page2_bindings.insert(
        NumpadKey::Num8,
        make_key(
            "OBS Live",
            "ObsStudio",
            "#26192e",
            "#c084fc",
            Action::ObsAction {
                command: ObsCommand::ToggleStream,
            },
            false,
        ),
    );
    page2_bindings.insert(
        NumpadKey::Num9,
        make_key(
            "Save Replay",
            "ObsStudio",
            "#292116",
            "#f59e0b",
            Action::ObsAction {
                command: ObsCommand::SaveReplayBuffer,
            },
            false,
        ),
    );
    page2_bindings.insert(
        NumpadKey::Num4,
        make_key(
            "Main Scene",
            "ObsStudio",
            "#192233",
            "#38bdf8",
            Action::ObsAction {
                command: ObsCommand::SwitchScene {
                    scene_name: "Scene".into(),
                },
            },
            false,
        ),
    );
    page2_bindings.insert(
        NumpadKey::Num5,
        make_key(
            "OBS Mic",
            "Mic",
            "#251923",
            "#f43f5e",
            Action::ObsAction {
                command: ObsCommand::ToggleInputMute {
                    input_name: "Mic/Aux".into(),
                },
            },
            false,
        ),
    );
    page2_bindings.insert(
        NumpadKey::Num6,
        make_key(
            "Virtual Cam",
            "Camera",
            "#142622",
            "#10b981",
            Action::ObsAction {
                command: ObsCommand::ToggleVirtualCam,
            },
            false,
        ),
    );
    page2_bindings.insert(
        NumpadKey::Num1,
        make_key(
            "Studio Cut",
            "Sparkles",
            "#16262e",
            "#22d3ee",
            Action::ObsAction {
                command: ObsCommand::TriggerTransition,
            },
            false,
        ),
    );
    page2_bindings.insert(
        NumpadKey::Num2,
        make_key(
            "Pause Rec",
            "Pause",
            "#262118",
            "#fbbf24",
            Action::ObsAction {
                command: ObsCommand::ToggleRecordPause,
            },
            false,
        ),
    );
    page2_bindings.insert(
        NumpadKey::Num3,
        make_key(
            "OBS Shot",
            "Image",
            "#142629",
            "#14b8a6",
            Action::ObsAction {
                command: ObsCommand::TakeSourceScreenshot {
                    source_name: "".into(),
                    file_path: None,
                },
            },
            false,
        ),
    );

    // Starter Folder: Apps & Web
    let mut apps_bindings = HashMap::new();
    apps_bindings.insert(
        NumpadKey::Num7,
        make_key(
            "YouTube",
            "Youtube",
            "#2b171b",
            "#ef4444",
            Action::OpenUrl {
                url: "https://www.youtube.com".into(),
            },
            false,
        ),
    );
    apps_bindings.insert(
        NumpadKey::Num8,
        make_key(
            "GitHub",
            "Github",
            "#1b1f2b",
            "#e4e4e7",
            Action::OpenUrl {
                url: "https://github.com".into(),
            },
            false,
        ),
    );
    apps_bindings.insert(
        NumpadKey::Num9,
        make_key(
            "Explorer",
            "FolderOpen",
            "#262118",
            "#f59e0b",
            Action::OpenApp {
                path: "explorer.exe".into(),
                args: vec![],
                working_dir: None,
            },
            false,
        ),
    );
    apps_bindings.insert(
        NumpadKey::Num4,
        make_key(
            "Notepad",
            "FileText",
            "#182230",
            "#60a5fa",
            Action::OpenApp {
                path: "notepad.exe".into(),
                args: vec![],
                working_dir: None,
            },
            false,
        ),
    );

    let mut folders = HashMap::new();
    folders.insert(
        apps_folder_id.clone(),
        DeckFolder {
            id: apps_folder_id,
            name: "Apps & Web".into(),
            bindings: apps_bindings,
        },
    );

    // Starter Coding Profile (Auto-Switch on VS Code)
    let mut coding_bindings = HashMap::new();
    coding_bindings.insert(
        NumpadKey::Num7,
        make_key(
            "Palette",
            "Command",
            "#1a2234",
            "#38bdf8",
            Action::Hotkey {
                keys: vec!["Ctrl".into(), "Shift".into(), "P".into()],
            },
            false,
        ),
    );
    coding_bindings.insert(
        NumpadKey::Num8,
        make_key(
            "Format",
            "Sparkles",
            "#1e1c36",
            "#a78bfa",
            Action::Hotkey {
                keys: vec!["Shift".into(), "Alt".into(), "F".into()],
            },
            false,
        ),
    );
    coding_bindings.insert(
        NumpadKey::Num9,
        make_key(
            "Comment",
            "Code",
            "#162626",
            "#34d399",
            Action::Hotkey {
                keys: vec!["Ctrl".into(), "/".into()],
            },
            false,
        ),
    );
    coding_bindings.insert(
        NumpadKey::Num4,
        make_key(
            "Save All",
            "Save",
            "#182534",
            "#60a5fa",
            Action::Hotkey {
                keys: vec!["Ctrl".into(), "S".into()],
            },
            false,
        ),
    );
    coding_bindings.insert(
        NumpadKey::Num5,
        make_key(
            "Term",
            "Terminal",
            "#19242e",
            "#22d3ee",
            Action::Hotkey {
                keys: vec!["Ctrl".into(), "`".into()],
            },
            false,
        ),
    );
    coding_bindings.insert(
        NumpadKey::Num6,
        make_key(
            "Search",
            "Search",
            "#241d30",
            "#c084fc",
            Action::Hotkey {
                keys: vec!["Ctrl".into(), "Shift".into(), "F".into()],
            },
            false,
        ),
    );

    AppConfig {
        version: CONFIG_VERSION,
        default_profile_id: default_profile_id.clone(),
        profiles: vec![
            Profile {
                id: default_profile_id,
                name: "Default".into(),
                icon: "Sparkles".into(),
                pages: vec![
                    DeckPage {
                        id: "page-1".into(),
                        name: "Main".into(),
                        bindings: page1_bindings,
                    },
                    DeckPage {
                        id: "page-2".into(),
                        name: "Streaming".into(),
                        bindings: page2_bindings,
                    },
                ],
                folders,
                linked_apps: vec![],
            },
            Profile {
                id: coding_profile_id,
                name: "Coding".into(),
                icon: "Code2".into(),
                pages: vec![DeckPage {
                    id: "page-coding-1".into(),
                    name: "VS Code".into(),
                    bindings: coding_bindings,
                }],
                folders: HashMap::new(),
                linked_apps: vec!["code.exe".into()],
            },
        ],
        settings: AppSettings::default(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_config_roundtrip_serialization() {
        let cfg = default_starter_config();
        assert_eq!(cfg.settings.language, "en");
        let json = serde_json::to_string_pretty(&cfg).expect("serialize");
        let parsed: AppConfig = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(cfg, parsed);
        assert_eq!(parsed.profiles.len(), 2);
        assert!(parsed.profiles[0].pages[0]
            .bindings
            .contains_key(&NumpadKey::Num8));
    }

    #[test]
    fn atomic_save_and_load_roundtrip() {
        let mut cfg = default_starter_config();
        cfg.settings.language = "id".into();
        let tmp_dir = std::env::temp_dir().join(format!("numdeck-test-{}", uuid::Uuid::new_v4()));
        let path = tmp_dir.join("config.json");

        save_config_to(&cfg, &path).expect("save config");
        let loaded = load_config_from(&path).expect("load config");
        assert_eq!(cfg, loaded);

        // Overwrite existing file cleanly
        cfg.settings.hud.peek_duration_ms = 3500;
        save_config_to(&cfg, &path).expect("overwrite config");
        let loaded2 = load_config_from(&path).expect("reload config");
        assert_eq!(loaded2.settings.hud.peek_duration_ms, 3500);

        let _ = fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn multi_action_and_all_variants_serialize() {
        let multi = Action::MultiAction {
            steps: vec![
                MultiActionStep {
                    action: Action::AudioControl {
                        command: AudioCommand::ToggleMicMute,
                        step: None,
                        value: None,
                        target: AudioTarget::Master,
                    },
                    delay_ms: 150,
                },
                MultiActionStep {
                    action: Action::ObsAction {
                        command: ObsCommand::SwitchScene {
                            scene_name: "BRB".into(),
                        },
                    },
                    delay_ms: 0,
                },
                MultiActionStep {
                    action: Action::HttpWebhook {
                        method: "POST".into(),
                        url: "http://localhost:8123/api/webhook/test".into(),
                        headers: vec![("Authorization".into(), "Bearer xyz".into())],
                        body: Some("{\"ok\":true}".into()),
                    },
                    delay_ms: 0,
                },
            ],
        };
        let encoded = serde_json::to_string(&multi).expect("encode");
        let decoded: Action = serde_json::from_str(&encoded).expect("decode");
        assert_eq!(multi, decoded);
    }

    #[test]
    fn hud_settings_backward_compatible_without_minimized_field() {
        let legacy_json = r#"{
            "mode": "pinned",
            "peek_duration_ms": 2400,
            "opacity": 0.9,
            "click_through": false,
            "x": 100,
            "y": 200
        }"#;
        let parsed: HudSettings = serde_json::from_str(legacy_json).expect("deserialize legacy hud");
        assert_eq!(parsed.mode, HudMode::Pinned);
        assert!(!parsed.minimized);
        assert!((parsed.scale - 1.0).abs() < f32::EPSILON);
    }

    #[test]
    fn profile_template_export_and_import_roundtrip() {
        let cfg = default_starter_config();
        let src_profile = &cfg.profiles[0];
        let tmp_dir = std::env::temp_dir().join(format!("numdeck-tpl-{}", uuid::Uuid::new_v4()));
        let tpl_path = tmp_dir.join("daily.numdeck-template.json");

        export_profile_template(src_profile, &tpl_path).expect("export template");
        let imported = import_profile_templates_from(&tpl_path).expect("import template");
        assert_eq!(imported.len(), 1);
        assert_eq!(imported[0].name, src_profile.name);
        assert_eq!(imported[0].pages.len(), src_profile.pages.len());
        assert_ne!(imported[0].id, src_profile.id, "Imported template must get a fresh ID");

        let _ = fs::remove_dir_all(&tmp_dir);
    }

    #[test]
    fn legacy_audio_control_defaults_to_mixer_active_target() {
        let legacy = r#"{"type":"audio_control","command":"volume_up","step":4,"value":null}"#;
        let parsed: Action = serde_json::from_str(legacy).expect("deserialize legacy audio_control");
        assert_eq!(
            parsed,
            Action::AudioControl {
                command: AudioCommand::VolumeUp,
                step: Some(4),
                value: None,
                target: AudioTarget::MixerActive,
            }
        );
    }

    #[test]
    fn legacy_play_sound_without_output_device_deserializes_cleanly() {
        let legacy = r#"{"type":"play_sound","file_path":"C:\\sfx\\horn.mp3","volume":0.9,"stop_previous":true}"#;
        let parsed: Action = serde_json::from_str(legacy).expect("deserialize legacy play_sound");
        assert_eq!(
            parsed,
            Action::PlaySound {
                file_path: "C:\\sfx\\horn.mp3".into(),
                volume: 0.9,
                stop_previous: true,
                output_device: None,
            }
        );
    }
}

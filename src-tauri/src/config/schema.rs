use serde::{Deserialize, Serialize};
use std::collections::HashMap;

pub const CONFIG_VERSION: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum NumpadKey {
    NumLock,
    Divide,
    Multiply,
    Subtract,
    Num7,
    Num8,
    Num9,
    Add,
    Num4,
    Num5,
    Num6,
    Num1,
    Num2,
    Num3,
    Enter,
    Num0,
    Decimal,
}

impl NumpadKey {
    pub const ALL: [NumpadKey; 17] = [
        NumpadKey::NumLock,
        NumpadKey::Divide,
        NumpadKey::Multiply,
        NumpadKey::Subtract,
        NumpadKey::Num7,
        NumpadKey::Num8,
        NumpadKey::Num9,
        NumpadKey::Add,
        NumpadKey::Num4,
        NumpadKey::Num5,
        NumpadKey::Num6,
        NumpadKey::Num1,
        NumpadKey::Num2,
        NumpadKey::Num3,
        NumpadKey::Enter,
        NumpadKey::Num0,
        NumpadKey::Decimal,
    ];

    pub fn bit_index(self) -> u32 {
        match self {
            NumpadKey::NumLock => 0,
            NumpadKey::Divide => 1,
            NumpadKey::Multiply => 2,
            NumpadKey::Subtract => 3,
            NumpadKey::Num7 => 4,
            NumpadKey::Num8 => 5,
            NumpadKey::Num9 => 6,
            NumpadKey::Add => 7,
            NumpadKey::Num4 => 8,
            NumpadKey::Num5 => 9,
            NumpadKey::Num6 => 10,
            NumpadKey::Num1 => 11,
            NumpadKey::Num2 => 12,
            NumpadKey::Num3 => 13,
            NumpadKey::Enter => 14,
            NumpadKey::Num0 => 15,
            NumpadKey::Decimal => 16,
        }
    }

    pub fn bit_mask(self) -> u32 {
        1u32 << self.bit_index()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum KeyIcon {
    None,
    Lucide { name: String },
    Emoji { value: String },
    Image { file_name: String },
}

impl Default for KeyIcon {
    fn default() -> Self {
        KeyIcon::None
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TextInputMode {
    UnicodeTyping,
    ClipboardPaste,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MediaCommand {
    PlayPause,
    Next,
    Previous,
    Stop,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AudioCommand {
    VolumeUp,
    VolumeDown,
    SetVolume,
    ToggleSpeakerMute,
    ToggleMicMute,
    CycleMixerTarget,
    SelectMixerTarget,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum AudioTarget {
    /// Follows whichever target is selected in the top Audio Mixer Bar (Master by default,
    /// or the selected app like Spotify/Discord).
    #[default]
    MixerActive,
    /// Always targets Windows Master Speaker output.
    Master,
    /// Targets whichever application window is currently focused (foreground).
    ForegroundApp,
    /// Always targets a specific application process (e.g. `spotify.exe`).
    SpecificApp {
        app_id: String,
        #[serde(default)]
        display_name: String,
    },
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ShellKind {
    PowerShell,
    Cmd,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum SystemPowerCommand {
    Lock,
    Sleep,
    Screenshot,
    ShowDesktop,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "op", rename_all = "snake_case")]
pub enum ObsCommand {
    // Scenes & Studio Mode
    SwitchScene {
        scene_name: String,
    },
    SetPreviewScene {
        scene_name: String,
    },
    TriggerTransition,
    ToggleStudioMode,
    SetTransition {
        transition_name: String,
        #[serde(default)]
        duration_ms: Option<u32>,
    },

    // Streaming & Recording
    ToggleStream,
    StartStream,
    StopStream,
    ToggleRecord,
    StartRecord,
    StopRecord,
    ToggleRecordPause,
    SplitRecordFile,
    CreateRecordChapter {
        #[serde(default)]
        chapter_name: Option<String>,
    },

    // Replay Buffer & Virtual Camera
    ToggleReplayBuffer,
    SaveReplayBuffer,
    ToggleVirtualCam,

    // OBS Audio Mixer
    ToggleInputMute {
        input_name: String,
    },
    SetInputMute {
        input_name: String,
        muted: bool,
    },
    AdjustInputVolume {
        input_name: String,
        delta_db: f64,
    },
    SetInputVolume {
        input_name: String,
        volume_db: f64,
    },
    SetInputMonitorType {
        input_name: String,
        monitor_type: String,
    },

    // Sources, Scene Items, Filters, Media & Text
    ToggleSceneItem {
        scene_name: String,
        item_name: String,
    },
    SetSceneItemEnabled {
        scene_name: String,
        item_name: String,
        enabled: bool,
    },
    ToggleSourceFilter {
        source_name: String,
        filter_name: String,
    },
    SetSourceFilterEnabled {
        source_name: String,
        filter_name: String,
        enabled: bool,
    },
    MediaAction {
        input_name: String,
        media_action: String,
    },
    RefreshBrowserSource {
        input_name: String,
    },
    SetTextSource {
        input_name: String,
        text: String,
    },
    TakeSourceScreenshot {
        #[serde(default)]
        source_name: String,
        #[serde(default)]
        file_path: Option<String>,
    },

    // Profiles, Collections, Hotkeys & Custom Request
    SwitchProfile {
        profile_name: String,
    },
    SwitchSceneCollection {
        collection_name: String,
    },
    TriggerHotkey {
        hotkey_name: String,
    },
    RawRequest {
        request_type: String,
        #[serde(default)]
        request_data_json: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum PageTarget {
    Next,
    Previous,
    Index { index: usize },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MultiActionStep {
    pub action: Action,
    #[serde(default)]
    pub delay_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum Action {
    None,
    OpenApp {
        path: String,
        #[serde(default)]
        args: Vec<String>,
        #[serde(default)]
        working_dir: Option<String>,
    },
    OpenUrl {
        url: String,
    },
    OpenPath {
        path: String,
    },
    Hotkey {
        keys: Vec<String>,
    },
    TextSnippet {
        text: String,
        #[serde(default = "default_text_mode")]
        mode: TextInputMode,
    },
    MediaControl {
        command: MediaCommand,
    },
    AudioControl {
        command: AudioCommand,
        #[serde(default)]
        step: Option<u8>,
        #[serde(default)]
        value: Option<u8>,
        #[serde(default)]
        target: AudioTarget,
    },
    PlaySound {
        file_path: String,
        #[serde(default = "default_sound_volume")]
        volume: f32,
        #[serde(default)]
        stop_previous: bool,
        /// Optional per-key output device override (`None` = use global Soundboard routing;
        /// `Some("__default__")` = local Windows Default Speaker only; `Some(name)` = specific device).
        #[serde(default)]
        output_device: Option<String>,
    },
    StopAllSounds,
    ShellCommand {
        shell: ShellKind,
        command: String,
        #[serde(default = "default_true")]
        hidden: bool,
    },
    HttpWebhook {
        method: String,
        url: String,
        #[serde(default)]
        headers: Vec<(String, String)>,
        #[serde(default)]
        body: Option<String>,
    },
    ObsAction {
        command: ObsCommand,
    },
    SystemPower {
        command: SystemPowerCommand,
    },
    OpenFolder {
        folder_id: String,
    },
    FolderBack,
    SwitchProfile {
        profile_id: String,
    },
    SwitchPage {
        target: PageTarget,
    },
    ToggleHud,
    MultiAction {
        steps: Vec<MultiActionStep>,
    },
}

fn default_text_mode() -> TextInputMode {
    TextInputMode::ClipboardPaste
}

fn default_sound_volume() -> f32 {
    0.85
}

fn default_true() -> bool {
    true
}

impl Default for Action {
    fn default() -> Self {
        Action::None
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct KeyBinding {
    pub label: String,
    #[serde(default = "default_true")]
    pub show_label: bool,
    #[serde(default)]
    pub icon: KeyIcon,
    #[serde(default = "default_bg_color")]
    pub bg_color: String,
    #[serde(default = "default_accent_color")]
    pub accent_color: String,
    #[serde(default = "default_text_color")]
    pub text_color: String,
    #[serde(default)]
    pub action: Action,
    #[serde(default)]
    pub repeat_on_hold: bool,
}

fn default_bg_color() -> String {
    "#181d2a".to_string()
}

fn default_accent_color() -> String {
    "#38bdf8".to_string()
}

fn default_text_color() -> String {
    "#f4f4f5".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DeckPage {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub bindings: HashMap<NumpadKey, KeyBinding>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DeckFolder {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub bindings: HashMap<NumpadKey, KeyBinding>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Profile {
    pub id: String,
    pub name: String,
    #[serde(default = "default_profile_icon")]
    pub icon: String,
    pub pages: Vec<DeckPage>,
    #[serde(default)]
    pub folders: HashMap<String, DeckFolder>,
    #[serde(default)]
    pub linked_apps: Vec<String>,
}

fn default_profile_icon() -> String {
    "Layers".to_string()
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ToggleMode {
    NumLockOff,
    NumLockOn,
    CustomHotkey,
    AlwaysOn,
}

impl ToggleMode {
    pub fn to_u8(self) -> u8 {
        match self {
            ToggleMode::NumLockOff => 0,
            ToggleMode::NumLockOn => 1,
            ToggleMode::CustomHotkey => 2,
            ToggleMode::AlwaysOn => 3,
        }
    }

    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => ToggleMode::NumLockOn,
            2 => ToggleMode::CustomHotkey,
            3 => ToggleMode::AlwaysOn,
            _ => ToggleMode::NumLockOff,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Default)]
#[serde(rename_all = "snake_case")]
pub enum KeyboardInputMode {
    #[default]
    AllKeyboards,
    SpecificDevice,
}

impl KeyboardInputMode {
    pub fn to_u8(self) -> u8 {
        match self {
            KeyboardInputMode::AllKeyboards => 0,
            KeyboardInputMode::SpecificDevice => 1,
        }
    }

    pub fn from_u8(v: u8) -> Self {
        match v {
            1 => KeyboardInputMode::SpecificDevice,
            _ => KeyboardInputMode::AllKeyboards,
        }
    }
}

/// Custom physical key trigger mapped to one of the 17 NumDeck slots (allows using
/// non-Numpad keyboards, 60%/TKL keyboards, or a second regular keyboard).
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CustomTriggerKey {
    pub vk: u32,
    #[serde(default)]
    pub scan: u32,
    #[serde(default)]
    pub extended: bool,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct KeyboardSettings {
    #[serde(default)]
    pub mode: KeyboardInputMode,
    #[serde(default)]
    pub target_device_id: Option<String>,
    #[serde(default)]
    pub target_vid_pid: Option<String>,
    #[serde(default)]
    pub target_device_name: Option<String>,
    #[serde(default = "default_true")]
    pub dedicated_ignore_numlock: bool,
    #[serde(default)]
    pub custom_triggers: HashMap<NumpadKey, CustomTriggerKey>,
}

impl Default for KeyboardSettings {
    fn default() -> Self {
        Self {
            mode: KeyboardInputMode::AllKeyboards,
            target_device_id: None,
            target_vid_pid: None,
            target_device_name: None,
            dedicated_ignore_numlock: true,
            custom_triggers: HashMap::new(),
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum HudMode {
    Off,
    AutoPeek,
    Pinned,
}

fn default_hud_scale() -> f32 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct HudSettings {
    pub mode: HudMode,
    pub peek_duration_ms: u64,
    pub opacity: f32,
    pub click_through: bool,
    #[serde(default = "default_true")]
    pub always_on_top: bool,
    #[serde(default)]
    pub minimized: bool,
    #[serde(default = "default_true")]
    pub show_now_playing: bool,
    #[serde(default = "default_hud_scale")]
    pub scale: f32,
    #[serde(default)]
    pub width: Option<f64>,
    #[serde(default)]
    pub height: Option<f64>,
    pub x: Option<i32>,
    pub y: Option<i32>,
}

impl Default for HudSettings {
    fn default() -> Self {
        Self {
            mode: HudMode::AutoPeek,
            peek_duration_ms: 2400,
            opacity: 0.92,
            click_through: false,
            always_on_top: true,
            minimized: false,
            show_now_playing: true,
            scale: 1.0,
            width: None,
            height: None,
            x: None,
            y: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ObsSettings {
    pub host: String,
    pub port: u16,
    pub password: String,
}

impl Default for ObsSettings {
    fn default() -> Self {
        Self {
            host: "127.0.0.1".to_string(),
            port: 4455,
            password: String::new(),
        }
    }
}

fn default_mic_gain() -> f32 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SoundboardSettings {
    /// Primary playback device for Soundboard SFX (`None` = Windows Default Speaker).
    /// Select a Virtual Audio Cable (e.g. `CABLE Input (VB-Audio Virtual Cable)`) to route SFX to Discord / Game Voice Chat.
    #[serde(default)]
    pub output_device: Option<String>,
    /// Also play a local monitor copy to headphones/speakers so you hear your own SFX when routing to a virtual mic.
    #[serde(default = "default_true")]
    pub monitor_enabled: bool,
    /// Local monitor output device (`None` = Windows Default Speaker). Automatically skipped if identical to `output_device`.
    #[serde(default)]
    pub monitor_device: Option<String>,
    /// Relative monitor volume multiplier (`0.0..=1.5`, default `0.85`).
    #[serde(default = "default_sound_volume")]
    pub monitor_volume: f32,
    /// Enable Built-in Voice Bridge: mixes your Real Microphone + Soundboard SFX into a Virtual Audio Cable
    /// simultaneously so Discord & Games hear both your voice and your sound effects without VoiceMeeter!
    #[serde(default)]
    pub voice_bridge_enabled: bool,
    /// Real physical microphone name for Voice Bridge (`None` = auto-pick Windows default real microphone).
    #[serde(default)]
    pub voice_bridge_mic_device: Option<String>,
    /// Real microphone gain multiplier inside Voice Bridge (`0.2..=2.0`, default `1.0`).
    #[serde(default = "default_mic_gain")]
    pub voice_bridge_mic_gain: f32,
    /// Automatically switch Windows Default Recording/Communication Microphone to the matching Virtual Mic
    /// (`CABLE Output`, etc.) when Voice Bridge starts, and restore the original microphone on stop / app exit.
    #[serde(default = "default_true")]
    pub voice_bridge_auto_default_mic: bool,
}

impl Default for SoundboardSettings {
    fn default() -> Self {
        Self {
            output_device: None,
            monitor_enabled: true,
            monitor_device: None,
            monitor_volume: default_sound_volume(),
            voice_bridge_enabled: false,
            voice_bridge_mic_device: None,
            voice_bridge_mic_gain: default_mic_gain(),
            voice_bridge_auto_default_mic: true,
        }
    }
}

pub fn default_mobile_port() -> u16 {
    8765
}

pub fn generate_mobile_token() -> String {
    const ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let bytes = *uuid::Uuid::new_v4().as_bytes();
    let mut out = String::with_capacity(8);
    for b in bytes.iter().take(8) {
        out.push(ALPHABET[(*b as usize) % ALPHABET.len()] as char);
    }
    out
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MobileSettings {
    #[serde(default)]
    pub enabled: bool,
    #[serde(default = "default_mobile_port")]
    pub port: u16,
    #[serde(default = "generate_mobile_token")]
    pub token: String,
    #[serde(default)]
    pub preferred_ip: Option<String>,
    /// When enabled, automatically pauses physical keyboard shortcuts while at least one
    /// phone/tablet is connected (Mobile-Only Mode to prevent accidental Numpad presses).
    #[serde(default)]
    pub disable_keyboard_when_connected: bool,
}

impl Default for MobileSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            port: default_mobile_port(),
            token: generate_mobile_token(),
            preferred_ip: None,
            disable_keyboard_when_connected: false,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ThemeMode {
    Dark,
    Light,
    System,
}

fn default_theme() -> ThemeMode {
    ThemeMode::Dark
}

fn default_language() -> String {
    "en".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AppSettings {
    pub toggle_mode: ToggleMode,
    pub custom_toggle_hotkey: Vec<String>,
    pub suppress_unbound_keys: bool,
    pub minimize_to_tray: bool,
    pub start_minimized: bool,
    pub autostart: bool,
    #[serde(default = "default_language")]
    pub language: String,
    #[serde(default = "default_theme")]
    pub theme: ThemeMode,
    #[serde(default)]
    pub keyboard: KeyboardSettings,
    pub hud: HudSettings,
    pub obs: ObsSettings,
    #[serde(default)]
    pub soundboard: SoundboardSettings,
    #[serde(default)]
    pub mobile: MobileSettings,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            toggle_mode: ToggleMode::NumLockOff,
            custom_toggle_hotkey: vec!["Ctrl".into(), "Alt".into(), "N".into()],
            suppress_unbound_keys: true,
            minimize_to_tray: true,
            start_minimized: false,
            autostart: false,
            language: default_language(),
            theme: ThemeMode::Dark,
            keyboard: KeyboardSettings::default(),
            hud: HudSettings::default(),
            obs: ObsSettings::default(),
            soundboard: SoundboardSettings::default(),
            mobile: MobileSettings::default(),
        }
    }
}

/// Portable single-profile template file format for sharing/reusing Numpad layouts.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ProfileTemplateFile {
    pub kind: String,
    pub version: u32,
    pub profile: Profile,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AppConfig {
    pub version: u32,
    pub default_profile_id: String,
    pub profiles: Vec<Profile>,
    pub settings: AppSettings,
}

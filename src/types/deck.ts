export type NumpadKey =
  | "NumLock"
  | "Divide"
  | "Multiply"
  | "Subtract"
  | "Num7"
  | "Num8"
  | "Num9"
  | "Add"
  | "Num4"
  | "Num5"
  | "Num6"
  | "Num1"
  | "Num2"
  | "Num3"
  | "Enter"
  | "Num0"
  | "Decimal";

export type KeyIcon =
  | { kind: "none" }
  | { kind: "lucide"; name: string }
  | { kind: "emoji"; value: string }
  | { kind: "image"; file_name: string };

export type TextInputMode = "unicode_typing" | "clipboard_paste";
export type MediaCommand = "play_pause" | "next" | "previous" | "stop";
export type AudioCommand =
  | "volume_up"
  | "volume_down"
  | "set_volume"
  | "toggle_speaker_mute"
  | "toggle_mic_mute"
  | "cycle_mixer_target"
  | "select_mixer_target";

export type AudioTarget =
  | { kind: "mixer_active" }
  | { kind: "master" }
  | { kind: "foreground_app" }
  | { kind: "specific_app"; app_id: string; display_name?: string };

export interface AudioAppSession {
  app_id: string;
  display_name: string;
  exe_path: string;
  volume: number;
  muted: boolean;
  active: boolean;
  icon_data_url: string | null;
}
export type ShellKind = "power_shell" | "cmd";
export type SystemPowerCommand = "lock" | "sleep" | "screenshot" | "show_desktop";

export type ObsCommand =
  // Scenes & Studio Mode
  | { op: "switch_scene"; scene_name: string }
  | { op: "set_preview_scene"; scene_name: string }
  | { op: "trigger_transition" }
  | { op: "toggle_studio_mode" }
  | { op: "set_transition"; transition_name: string; duration_ms?: number | null }
  // Streaming & Recording
  | { op: "toggle_stream" }
  | { op: "start_stream" }
  | { op: "stop_stream" }
  | { op: "toggle_record" }
  | { op: "start_record" }
  | { op: "stop_record" }
  | { op: "toggle_record_pause" }
  | { op: "split_record_file" }
  | { op: "create_record_chapter"; chapter_name?: string | null }
  // Replay Buffer & Virtual Camera
  | { op: "toggle_replay_buffer" }
  | { op: "save_replay_buffer" }
  | { op: "toggle_virtual_cam" }
  // OBS Audio Mixer
  | { op: "toggle_input_mute"; input_name: string }
  | { op: "set_input_mute"; input_name: string; muted: boolean }
  | { op: "adjust_input_volume"; input_name: string; delta_db: number }
  | { op: "set_input_volume"; input_name: string; volume_db: number }
  | { op: "set_input_monitor_type"; input_name: string; monitor_type: string }
  // Sources, Scene Items, Filters, Media & Text
  | { op: "toggle_scene_item"; scene_name: string; item_name: string }
  | { op: "set_scene_item_enabled"; scene_name: string; item_name: string; enabled: boolean }
  | { op: "toggle_source_filter"; source_name: string; filter_name: string }
  | { op: "set_source_filter_enabled"; source_name: string; filter_name: string; enabled: boolean }
  | { op: "media_action"; input_name: string; media_action: string }
  | { op: "refresh_browser_source"; input_name: string }
  | { op: "set_text_source"; input_name: string; text: string }
  | { op: "take_source_screenshot"; source_name: string; file_path?: string | null }
  // Profiles, Collections, Hotkeys & Custom Request
  | { op: "switch_profile"; profile_name: string }
  | { op: "switch_scene_collection"; collection_name: string }
  | { op: "trigger_hotkey"; hotkey_name: string }
  | { op: "raw_request"; request_type: string; request_data_json?: string | null };

export interface ObsInputInfo {
  name: string;
  kind: string;
}

export interface ObsSceneItemInfo {
  id: number;
  source_name: string;
  enabled: boolean;
}

export interface ObsFilterInfo {
  name: string;
  kind: string;
  enabled: boolean;
}

export interface ObsMetadata {
  obs_version: string;
  ws_version: string;
  current_scene: string | null;
  current_preview_scene: string | null;
  studio_mode_enabled: boolean;
  scenes: string[];
  inputs: ObsInputInfo[];
  transitions: string[];
  current_transition: string | null;
  profiles: string[];
  current_profile: string | null;
  scene_collections: string[];
  current_scene_collection: string | null;
  hotkeys: string[];
}

export type PageTarget =
  | { mode: "next" }
  | { mode: "previous" }
  | { mode: "index"; index: number };

export interface MultiActionStep {
  action: Action;
  delay_ms: number;
}

export type Action =
  | { type: "none" }
  | { type: "open_app"; path: string; args: string[]; working_dir?: string | null }
  | { type: "open_url"; url: string }
  | { type: "open_path"; path: string }
  | { type: "hotkey"; keys: string[] }
  | { type: "text_snippet"; text: string; mode: TextInputMode }
  | { type: "media_control"; command: MediaCommand }
  | {
      type: "audio_control";
      command: AudioCommand;
      step?: number | null;
      value?: number | null;
      target?: AudioTarget;
    }
  | {
      type: "play_sound";
      file_path: string;
      volume: number;
      stop_previous: boolean;
      output_device?: string | null;
    }
  | { type: "stop_all_sounds" }
  | { type: "shell_command"; shell: ShellKind; command: string; hidden: boolean }
  | { type: "http_webhook"; method: string; url: string; headers: [string, string][]; body?: string | null }
  | { type: "obs_action"; command: ObsCommand }
  | { type: "system_power"; command: SystemPowerCommand }
  | { type: "open_folder"; folder_id: string }
  | { type: "folder_back" }
  | { type: "switch_profile"; profile_id: string }
  | { type: "switch_page"; target: PageTarget }
  | { type: "toggle_hud" }
  | { type: "multi_action"; steps: MultiActionStep[] };

export interface KeyBinding {
  label: string;
  show_label: boolean;
  icon: KeyIcon;
  bg_color: string;
  accent_color: string;
  text_color: string;
  action: Action;
  repeat_on_hold: boolean;
}

export interface DeckPage {
  id: string;
  name: string;
  bindings: Partial<Record<NumpadKey, KeyBinding>>;
}

export interface DeckFolder {
  id: string;
  name: string;
  bindings: Partial<Record<NumpadKey, KeyBinding>>;
}

export interface Profile {
  id: string;
  name: string;
  icon: string;
  pages: DeckPage[];
  folders: Record<string, DeckFolder>;
  linked_apps: string[];
}

export type ToggleMode = "num_lock_off" | "num_lock_on" | "custom_hotkey" | "always_on";
export type HudMode = "off" | "auto_peek" | "pinned";
export type KeyboardInputMode = "all_keyboards" | "specific_device";

export interface CustomTriggerKey {
  vk: number;
  scan: number;
  extended: boolean;
  label: string;
}

export interface KeyboardSettings {
  mode: KeyboardInputMode;
  target_device_id: string | null;
  target_vid_pid: string | null;
  target_device_name: string | null;
  dedicated_ignore_numlock: boolean;
  custom_triggers: Partial<Record<NumpadKey, CustomTriggerKey>>;
}

export interface ConnectedKeyboard {
  device_id: string;
  vid_pid: string | null;
  interface_tag: string | null;
  name: string;
  key_count: number;
}

export interface DetectedKeyboardEvent {
  device_id: string;
  vid_pid: string | null;
  name: string;
  key_label: string;
}

export interface RecordedTriggerEvent {
  trigger: CustomTriggerKey;
  device_id: string | null;
  device_name: string | null;
}

export interface HudSettings {
  mode: HudMode;
  peek_duration_ms: number;
  opacity: number;
  click_through: boolean;
  always_on_top: boolean;
  minimized: boolean;
  show_now_playing?: boolean;
  scale: number;
  width: number | null;
  height: number | null;
  x: number | null;
  y: number | null;
}

export interface ObsSettings {
  host: string;
  port: number;
  password: string;
}

export interface SoundboardSettings {
  output_device: string | null;
  monitor_enabled: boolean;
  monitor_device: string | null;
  monitor_volume: number;
  voice_bridge_enabled?: boolean;
  voice_bridge_mic_device?: string | null;
  voice_bridge_mic_gain?: number;
  voice_bridge_auto_default_mic?: boolean;
}

export interface AudioOutputDeviceInfo {
  name: string;
  is_default: boolean;
  is_virtual: boolean;
}

export interface AudioInputDeviceInfo {
  id: string;
  name: string;
  is_default: boolean;
  is_virtual: boolean;
}

export interface VoiceBridgeStatus {
  active: boolean;
  mic_device_name: string | null;
  virtual_render_name: string | null;
  virtual_capture_name: string | null;
  default_mic_switched: boolean;
  previous_default_mic_name: string | null;
  has_virtual_cable: boolean;
  mic_level: number;
  last_error: string | null;
  input_devices: AudioInputDeviceInfo[];
  output_devices: AudioOutputDeviceInfo[];
}

export interface VbCableInstallResult {
  installed: boolean;
  virtual_cable_detected: boolean;
  detected_render_name: string | null;
  detected_capture_name: string | null;
  reboot_recommended: boolean;
  message: string;
}

export interface LocalIpInfo {
  ip: string;
  adapter_name: string;
  description?: string;
  is_primary: boolean;
  is_virtual: boolean;
  is_usb_tether?: boolean;
}

export interface MobileSettings {
  enabled: boolean;
  port: number;
  token: string;
  preferred_ip: string | null;
  disable_keyboard_when_connected?: boolean;
}

export interface MobileRuntimeStatus {
  running: boolean;
  port: number;
  connected_clients: number;
  last_error: string | null;
  ips: LocalIpInfo[];
}

export type Lang = "id" | "en";
export type ThemeMode = "dark" | "light" | "system";

export interface AppSettings {
  toggle_mode: ToggleMode;
  custom_toggle_hotkey: string[];
  suppress_unbound_keys: boolean;
  minimize_to_tray: boolean;
  start_minimized: boolean;
  autostart: boolean;
  language: Lang;
  theme: ThemeMode;
  keyboard: KeyboardSettings;
  hud: HudSettings;
  obs: ObsSettings;
  soundboard?: SoundboardSettings;
  mobile?: MobileSettings;
}

export interface AppConfig {
  version: number;
  default_profile_id: string;
  profiles: Profile[];
  settings: AppSettings;
}

export interface FolderBreadcrumb {
  id: string;
  name: string;
}

export interface NowPlayingInfo {
  title: string;
  artist: string;
  album: string | null;
  source_app: string;
  playing: boolean;
  artwork_data_url: string | null;
}

export interface FrontendStateSnapshot {
  config: AppConfig;
  deck_active: boolean;
  numlock_on: boolean;
  active_profile_id: string;
  manual_profile_override: boolean;
  active_page_index: number;
  folder_breadcrumbs: FolderBreadcrumb[];
  active_foreground_exe: string | null;
  mic_muted: boolean;
  speaker_muted: boolean;
  speaker_volume: number;
  selected_audio_app: string | null;
  audio_sessions: AudioAppSession[];
  now_playing?: NowPlayingInfo | null;
  obs_status?: ObsLiveStatus;
  mobile_status?: MobileRuntimeStatus;
  keyboard_paused_by_mobile?: boolean;
}

export interface ObsLiveStatus {
  connected: boolean;
  streaming: boolean;
  recording: boolean;
  recording_paused: boolean;
  record_seconds: number;
  stream_seconds: number;
  replay_buffer_active: boolean;
  virtual_cam_active: boolean;
  studio_mode_enabled: boolean;
  current_scene: string | null;
  current_preview_scene: string | null;
  muted_inputs: Record<string, boolean>;
  scene_items_enabled: Record<string, Record<string, boolean>>;
  filters_enabled: Record<string, Record<string, boolean>>;
}

export interface KeyStateEvent {
  key: NumpadKey;
  pressed: boolean;
}

export interface ToastEvent {
  kind: "info" | "success" | "error";
  message: string;
}

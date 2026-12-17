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
  | { op: "switch_scene"; scene_name: string }
  | { op: "toggle_record" }
  | { op: "toggle_stream" }
  | { op: "toggle_input_mute"; input_name: string }
  | { op: "toggle_scene_item"; scene_name: string; item_name: string };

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
  | { type: "play_sound"; file_path: string; volume: number; stop_previous: boolean }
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
}

export interface KeyStateEvent {
  key: NumpadKey;
  pressed: boolean;
}

export interface ToastEvent {
  kind: "info" | "success" | "error";
  message: string;
}

import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  Action,
  AppConfig,
  AudioAppSession,
  AudioOutputDeviceInfo,
  ConnectedKeyboard,
  DetectedKeyboardEvent,
  FrontendStateSnapshot,
  HudMode,
  KeyStateEvent,
  MediaCommand,
  MobileRuntimeStatus,
  ObsFilterInfo,
  ObsMetadata,
  ObsSceneItemInfo,
  ObsSettings,
  RecordedTriggerEvent,
  ToastEvent,
  VbCableInstallResult,
  VoiceBridgeStatus,
} from "../types/deck";

const iconCache = new Map<string, string>();

export const tauriApi = {
  getState: () => invoke<FrontendStateSnapshot>("get_state"),

  saveConfig: (newConfig: AppConfig) =>
    invoke<FrontendStateSnapshot>("save_config", { newConfig }),

  setDeckActive: (active: boolean) =>
    invoke<FrontendStateSnapshot>("set_deck_active", { active }),

  setRecordingHotkey: (recording: boolean) =>
    invoke<void>("set_recording_hotkey", { recording }),

  listConnectedKeyboards: () =>
    invoke<ConnectedKeyboard[]>("list_connected_keyboards"),

  setDetectingKeyboard: (detecting: boolean) =>
    invoke<void>("set_detecting_keyboard", { detecting }),

  setRecordingTrigger: (recording: boolean) =>
    invoke<void>("set_recording_trigger", { recording }),

  switchProfile: (profileId: string, pinManual: boolean) =>
    invoke<FrontendStateSnapshot>("switch_profile", { profileId, pinManual }),

  setManualProfileOverride: (manual: boolean) =>
    invoke<FrontendStateSnapshot>("set_manual_profile_override", { manual }),

  switchPage: (pageIndex: number) =>
    invoke<FrontendStateSnapshot>("switch_page", { pageIndex }),

  enterFolder: (folderId: string) =>
    invoke<FrontendStateSnapshot>("enter_folder", { folderId }),

  exitFolder: (toRoot = false) =>
    invoke<FrontendStateSnapshot>("exit_folder", { toRoot }),

  testAction: (action: Action) => invoke<void>("test_action", { action }),

  triggerKey: (key: string) => invoke<void>("trigger_key", { key }),

  mediaTransport: (command: MediaCommand) =>
    invoke<void>("media_transport", { command }),

  getAudioStatus: () =>
    invoke<{ mic_muted: boolean; speaker_muted: boolean; speaker_volume: number }>(
      "get_audio_status"
    ),

  listAudioSessions: () => invoke<AudioAppSession[]>("list_audio_sessions"),

  setSelectedAudioApp: (appId: string | null) =>
    invoke<FrontendStateSnapshot>("set_selected_audio_app", { appId }),

  setAppAudioVolume: (appId: string, volume: number) =>
    invoke<FrontendStateSnapshot>("set_app_audio_volume", { appId, volume }),

  toggleAppAudioMute: (appId: string) =>
    invoke<FrontendStateSnapshot>("toggle_app_audio_mute", { appId }),

  listSoundboardDevices: () =>
    invoke<AudioOutputDeviceInfo[]>("list_soundboard_devices"),

  testSoundboardRouting: () => invoke<string>("test_soundboard_routing"),

  stopAllSounds: () => invoke<void>("stop_all_sounds"),

  getVoiceBridgeStatus: () =>
    invoke<VoiceBridgeStatus>("get_voice_bridge_status"),

  getVoiceBridgeLevel: () => invoke<number>("get_voice_bridge_level"),

  setVoiceBridgeEnabled: (enabled: boolean) =>
    invoke<VoiceBridgeStatus>("set_voice_bridge_enabled", { enabled }),

  installVbCable: () => invoke<VbCableInstallResult>("install_vb_cable"),

  restoreOriginalMic: () => invoke<string>("restore_original_mic"),

  getMobileStatus: () => invoke<MobileRuntimeStatus>("get_mobile_status"),

  regenerateMobileToken: () =>
    invoke<FrontendStateSnapshot>("regenerate_mobile_token"),

  openMobileFirewall: () => invoke<number>("open_mobile_firewall"),

  listRunningApps: () => invoke<string[]>("list_running_apps"),

  importCustomIcon: (sourcePath: string) =>
    invoke<string>("import_custom_icon", { sourcePath }),

  extractAppIcon: (appPath: string) =>
    invoke<string>("extract_app_icon", { appPath }),

  readIconDataUrl: async (fileName: string): Promise<string> => {
    const cached = iconCache.get(fileName);
    if (cached) return cached;
    const url = await invoke<string>("read_icon_data_url", { fileName });
    iconCache.set(fileName, url);
    return url;
  },

  exportConfigFile: (destPath: string) =>
    invoke<void>("export_config_file", { destPath }),

  importConfigFile: (srcPath: string) =>
    invoke<FrontendStateSnapshot>("import_config_file", { srcPath }),

  exportProfileTemplate: (profileId: string, destPath: string) =>
    invoke<void>("export_profile_template", { profileId, destPath }),

  importProfileTemplate: (srcPath: string) =>
    invoke<FrontendStateSnapshot>("import_profile_template", { srcPath }),

  resetSettingsOnly: () =>
    invoke<FrontendStateSnapshot>("reset_settings_only"),

  resetAllConfig: () => invoke<FrontendStateSnapshot>("reset_all_config"),

  testObsConnection: (settings: ObsSettings) =>
    invoke<string>("test_obs_connection", { settings }),

  getObsScenes: (settings: ObsSettings) =>
    invoke<string[]>("get_obs_scenes", { settings }),

  getObsMetadata: (settings: ObsSettings) =>
    invoke<ObsMetadata>("get_obs_metadata", { settings }),

  getObsSceneItems: (settings: ObsSettings, sceneName: string) =>
    invoke<ObsSceneItemInfo[]>("get_obs_scene_items", { settings, sceneName }),

  getObsSourceFilters: (settings: ObsSettings, sourceName: string) =>
    invoke<ObsFilterInfo[]>("get_obs_source_filters", { settings, sourceName }),

  refreshObsStatus: () =>
    invoke<import("../types/deck").ObsLiveStatus>("refresh_obs_status"),

  setHudMode: (mode: HudMode) =>
    invoke<FrontendStateSnapshot>("set_hud_mode", { mode }),

  hideHud: () => invoke<FrontendStateSnapshot>("hide_hud"),

  showHud: (minimized?: boolean) =>
    invoke<FrontendStateSnapshot>("show_hud", { minimized: minimized ?? null }),

  setHudMinimized: (minimized: boolean) =>
    invoke<FrontendStateSnapshot>("set_hud_minimized", { minimized }),

  previewHudScale: (scale: number) => invoke<void>("preview_hud_scale", { scale }),

  setHudScale: (scale: number) =>
    invoke<FrontendStateSnapshot>("set_hud_scale", { scale }),

  previewHudBounds: (
    x: number | null,
    y: number | null,
    width: number,
    height: number
  ) => invoke<void>("preview_hud_bounds", { x, y, width, height }),

  setHudBounds: (
    x: number | null,
    y: number | null,
    width: number,
    height: number
  ) => invoke<FrontendStateSnapshot>("set_hud_bounds", { x, y, width, height }),

  setHudOpacity: (opacity: number) =>
    invoke<FrontendStateSnapshot>("set_hud_opacity", { opacity }),

  setHudAlwaysOnTop: (alwaysOnTop: boolean) =>
    invoke<FrontendStateSnapshot>("set_hud_always_on_top", { alwaysOnTop }),

  setHudClickThrough: (clickThrough: boolean) =>
    invoke<FrontendStateSnapshot>("set_hud_click_through", { clickThrough }),

  previewHudPosition: (x: number, y: number) =>
    invoke<void>("preview_hud_position", { x, y }),

  saveHudPosition: (x: number, y: number) =>
    invoke<void>("save_hud_position", { x, y }),

  resetHudPosition: () => invoke<FrontendStateSnapshot>("reset_hud_position"),

  triggerHudPeek: () => invoke<void>("trigger_hud_peek"),

  quitApp: () => invoke<void>("quit_app"),

  onStateUpdated: (cb: (snap: FrontendStateSnapshot) => void): Promise<UnlistenFn> =>
    listen<FrontendStateSnapshot>("numdeck://state-updated", (ev) => cb(ev.payload)),

  onKeyState: (cb: (ev: KeyStateEvent) => void): Promise<UnlistenFn> =>
    listen<KeyStateEvent>("numdeck://key-state", (ev) => cb(ev.payload)),

  onClearPressed: (cb: () => void): Promise<UnlistenFn> =>
    listen<void>("numdeck://clear-pressed", () => cb()),

  onToast: (cb: (ev: ToastEvent) => void): Promise<UnlistenFn> =>
    listen<ToastEvent>("numdeck://toast", (ev) => cb(ev.payload)),

  onKeyboardsChanged: (cb: () => void): Promise<UnlistenFn> =>
    listen<void>("numdeck://keyboards-changed", () => cb()),

  onKeyboardDetected: (cb: (ev: DetectedKeyboardEvent) => void): Promise<UnlistenFn> =>
    listen<DetectedKeyboardEvent>("numdeck://keyboard-detected", (ev) => cb(ev.payload)),

  onTriggerRecorded: (cb: (ev: RecordedTriggerEvent) => void): Promise<UnlistenFn> =>
    listen<RecordedTriggerEvent>("numdeck://trigger-recorded", (ev) => cb(ev.payload)),
};

import type { Action, KeyBinding, Lang } from "../types/deck";

export interface ActionTemplate {
  id: string;
  category: "system" | "keyboard" | "media" | "navigation" | "streaming";
  titleId: string;
  titleEn: string;
  descId: string;
  descEn: string;
  lucideIcon: string;
  bgColor: string;
  accentColor: string;
  createBinding: (lang?: Lang) => KeyBinding;
}

export const ACTION_CATEGORIES = [
  { id: "system", labelId: "Sistem & Aplikasi", labelEn: "System & Launch" },
  { id: "keyboard", labelId: "Keyboard & Makro", labelEn: "Keyboard & Macros" },
  { id: "media", labelId: "Media & Audio", labelEn: "Media & Audio" },
  { id: "navigation", labelId: "Navigasi NumDeck", labelEn: "NumDeck Navigation" },
  { id: "streaming", labelId: "OBS & Integrasi", labelEn: "OBS & Integrations" },
] as const;

function binding(
  label: string,
  iconName: string,
  bg: string,
  accent: string,
  action: Action,
  repeat_on_hold = false
): KeyBinding {
  return {
    label,
    show_label: true,
    icon: { kind: "lucide", name: iconName },
    bg_color: bg,
    accent_color: accent,
    text_color: "#f4f4f5",
    action,
    repeat_on_hold,
  };
}

export const ACTION_CATALOG: ActionTemplate[] = [
  // System & Launch
  {
    id: "open_app",
    category: "system",
    titleId: "Buka Aplikasi",
    titleEn: "Open App",
    descId: "Jalankan file .exe atau aplikasi Windows",
    descEn: "Launch a Windows .exe or shortcut",
    lucideIcon: "AppWindow",
    bgColor: "#172230",
    accentColor: "#38bdf8",
    createBinding: (lang = "en") =>
      binding(lang === "id" ? "Aplikasi" : "App", "AppWindow", "#172230", "#38bdf8", {
        type: "open_app",
        path: "notepad.exe",
        args: [],
        working_dir: null,
      }),
  },
  {
    id: "open_url",
    category: "system",
    titleId: "Buka Website",
    titleEn: "Open Website",
    descId: "Buka alamat URL di browser default",
    descEn: "Open a URL in your default browser",
    lucideIcon: "Globe",
    bgColor: "#16262e",
    accentColor: "#22d3ee",
    createBinding: () =>
      binding("Website", "Globe", "#16262e", "#22d3ee", {
        type: "open_url",
        url: "https://",
      }),
  },
  {
    id: "open_path",
    category: "system",
    titleId: "Buka Folder / File",
    titleEn: "Open Folder / File",
    descId: "Buka direktori atau dokumen dengan Explorer",
    descEn: "Open a folder or file in Explorer",
    lucideIcon: "FolderOpen",
    bgColor: "#262118",
    accentColor: "#f59e0b",
    createBinding: () =>
      binding("Folder", "FolderOpen", "#262118", "#f59e0b", {
        type: "open_path",
        path: "",
      }),
  },
  {
    id: "shell_command",
    category: "system",
    titleId: "Perintah Terminal",
    titleEn: "Shell Command",
    descId: "Jalankan skrip PowerShell atau CMD",
    descEn: "Run a PowerShell or CMD command",
    lucideIcon: "Terminal",
    bgColor: "#161f29",
    accentColor: "#2dd4bf",
    createBinding: () =>
      binding("Script", "Terminal", "#161f29", "#2dd4bf", {
        type: "shell_command",
        shell: "power_shell",
        command: "",
        hidden: true,
      }),
  },
  {
    id: "system_power",
    category: "system",
    titleId: "Utilitas Sistem",
    titleEn: "System Utility",
    descId: "Screenshot, Kunci PC, Sleep, Show Desktop",
    descEn: "Screenshot, Lock PC, Sleep, Show Desktop",
    lucideIcon: "Monitor",
    bgColor: "#1a2426",
    accentColor: "#10b981",
    createBinding: () =>
      binding("Screenshot", "Camera", "#162726", "#10b981", {
        type: "system_power",
        command: "screenshot",
      }),
  },

  // Keyboard & Macros
  {
    id: "hotkey",
    category: "keyboard",
    titleId: "Hotkey / Shortcut",
    titleEn: "Hotkey",
    descId: "Kirim kombinasi shortcut seperti Ctrl+Shift+M",
    descEn: "Send a keyboard shortcut combination",
    lucideIcon: "Keyboard",
    bgColor: "#1d1f36",
    accentColor: "#818cf8",
    createBinding: () =>
      binding("Hotkey", "Keyboard", "#1d1f36", "#818cf8", {
        type: "hotkey",
        keys: ["Ctrl", "C"],
      }),
  },
  {
    id: "text_snippet",
    category: "keyboard",
    titleId: "Ketik Teks Cepat",
    titleEn: "Text Snippet",
    descId: "Ketik atau tempel template teks/emoji otomatis",
    descEn: "Auto-type or paste reusable text snippets",
    lucideIcon: "Type",
    bgColor: "#1f1d33",
    accentColor: "#a78bfa",
    createBinding: (lang = "en") =>
      binding(lang === "id" ? "Teks" : "Text", "Type", "#1f1d33", "#a78bfa", {
        type: "text_snippet",
        text: "",
        mode: "clipboard_paste",
      }),
  },
  {
    id: "multi_action",
    category: "keyboard",
    titleId: "Multi-Action",
    titleEn: "Multi-Action",
    descId: "Jalankan beberapa aksi berurutan dengan jeda",
    descEn: "Run a sequence of actions with optional delays",
    lucideIcon: "Layers",
    bgColor: "#261b33",
    accentColor: "#e879f9",
    createBinding: () =>
      binding("Multi", "Layers", "#261b33", "#e879f9", {
        type: "multi_action",
        steps: [
          {
            action: { type: "audio_control", command: "toggle_mic_mute", step: null, value: null },
            delay_ms: 100,
          },
        ],
      }),
  },

  // Media & Audio
  {
    id: "media_control",
    category: "media",
    titleId: "Kontrol Media",
    titleEn: "Media Control",
    descId: "Play/Pause, Next, Previous, Stop",
    descEn: "Play/Pause, Next, Previous, Stop",
    lucideIcon: "Play",
    bgColor: "#1d1f38",
    accentColor: "#6366f1",
    createBinding: () =>
      binding("Play/Pause", "Play", "#1d1f38", "#6366f1", {
        type: "media_control",
        command: "play_pause",
      }),
  },
  {
    id: "mic_mute",
    category: "media",
    titleId: "Mute Mikrofon",
    titleEn: "Toggle Mic Mute",
    descId: "Bisu/aktifkan mic Windows dengan status live",
    descEn: "Mute/unmute Windows microphone with live badge",
    lucideIcon: "Mic",
    bgColor: "#251923",
    accentColor: "#f43f5e",
    createBinding: () =>
      binding("Mute Mic", "Mic", "#251923", "#f43f5e", {
        type: "audio_control",
        command: "toggle_mic_mute",
        step: null,
        value: null,
      }),
  },
  {
    id: "audio_volume",
    category: "media",
    titleId: "Volume & Speaker",
    titleEn: "Volume & Speaker",
    descId: "Naik/turun volume, atur persen, atau mute (Master / App)",
    descEn: "Volume up/down, exact %, or mute (Master / App)",
    lucideIcon: "Volume2",
    bgColor: "#172434",
    accentColor: "#0ea5e9",
    createBinding: () =>
      binding("Vol +", "Volume2", "#172434", "#0ea5e9", {
        type: "audio_control",
        command: "volume_up",
        step: 4,
        value: null,
        target: { kind: "mixer_active" },
      }, true),
  },
  {
    id: "audio_mixer_cycle",
    category: "media",
    titleId: "Ganti Target Audio (Mixer)",
    titleEn: "Switch Audio Mixer App",
    descId: "Ganti target Bar Audio & tombol Overlay antar Master / Spotify / Discord / Game",
    descEn: "Cycle Audio Bar & Overlay volume keys between Master and active apps",
    lucideIcon: "SlidersHorizontal",
    bgColor: "#142624",
    accentColor: "#10b981",
    createBinding: () =>
      binding("Mixer", "SlidersHorizontal", "#142624", "#10b981", {
        type: "audio_control",
        command: "cycle_mixer_target",
        step: null,
        value: null,
        target: { kind: "mixer_active" },
      }),
  },
  {
    id: "audio_app_specific",
    category: "media",
    titleId: "Volume Khusus Aplikasi",
    titleEn: "Per-App Volume Control",
    descId: "Atur volume/mute 1 aplikasi tertentu atau aplikasi aktif dengan ikon asli",
    descEn: "Control volume/mute of a specific app or focused app with its real icon",
    lucideIcon: "AudioLines",
    bgColor: "#15252b",
    accentColor: "#14b8a6",
    createBinding: () =>
      binding("App Vol", "AudioLines", "#15252b", "#14b8a6", {
        type: "audio_control",
        command: "toggle_speaker_mute",
        step: 5,
        value: null,
        target: { kind: "foreground_app" },
      }),
  },
  {
    id: "play_sound",
    category: "media",
    titleId: "Soundboard (SFX)",
    titleEn: "Play Sound (SFX)",
    descId: "Putar efek suara .mp3 / .wav / .ogg",
    descEn: "Play a local .mp3 / .wav / .ogg sound clip",
    lucideIcon: "Music",
    bgColor: "#261b2a",
    accentColor: "#f472b6",
    createBinding: () =>
      binding("Sound", "Music", "#261b2a", "#f472b6", {
        type: "play_sound",
        file_path: "",
        volume: 0.85,
        stop_previous: false,
        output_device: null,
      }),
  },
  {
    id: "stop_all_sounds",
    category: "media",
    titleId: "Stop Semua SFX",
    titleEn: "Stop All Sounds",
    descId: "Hentikan semua audio soundboard yang sedang diputar",
    descEn: "Immediately stop all playing soundboard clips",
    lucideIcon: "Square",
    bgColor: "#261a20",
    accentColor: "#f43f5e",
    createBinding: () =>
      binding("Stop SFX", "Square", "#261a20", "#f43f5e", {
        type: "stop_all_sounds",
      }),
  },

  // Navigation
  {
    id: "open_folder",
    category: "navigation",
    titleId: "Buat / Buka Folder",
    titleEn: "Folder",
    descId: "Kelompokkan sub-tombol di dalam folder",
    descEn: "Group sub-keys inside a nested folder",
    lucideIcon: "Folder",
    bgColor: "#262118",
    accentColor: "#fbbf24",
    createBinding: (lang = "en") =>
      binding(lang === "id" ? "Folder Baru" : "New Folder", "Folder", "#262118", "#fbbf24", {
        type: "open_folder",
        folder_id: "",
      }),
  },
  {
    id: "switch_page",
    category: "navigation",
    titleId: "Pindah Halaman",
    titleEn: "Switch Page",
    descId: "Pindah ke halaman berikutnya/sebelumnya/tertentu",
    descEn: "Navigate to next, previous, or specific page",
    lucideIcon: "ArrowRightCircle",
    bgColor: "#17252b",
    accentColor: "#34d399",
    createBinding: () =>
      binding("Next Page", "ArrowRightCircle", "#17252b", "#34d399", {
        type: "switch_page",
        target: { mode: "next" },
      }),
  },
  {
    id: "switch_profile",
    category: "navigation",
    titleId: "Ganti Profil",
    titleEn: "Switch Profile",
    descId: "Langsung pindah ke profil NumDeck lain",
    descEn: "Jump directly to another NumDeck profile",
    lucideIcon: "Sliders",
    bgColor: "#1a2033",
    accentColor: "#60a5fa",
    createBinding: (lang = "en") =>
      binding(lang === "id" ? "Profil" : "Profile", "Sliders", "#1a2033", "#60a5fa", {
        type: "switch_profile",
        profile_id: "",
      }),
  },
  {
    id: "toggle_hud",
    category: "navigation",
    titleId: "Toggle Overlay HUD",
    titleEn: "Toggle Overlay HUD",
    descId: "Pin / sembunyikan Mini Overlay HUD di layar",
    descEn: "Pin or hide the Mini Overlay HUD",
    lucideIcon: "LayoutGrid",
    bgColor: "#1f1b33",
    accentColor: "#a855f7",
    createBinding: () =>
      binding("Overlay", "LayoutGrid", "#1f1b33", "#a855f7", {
        type: "toggle_hud",
      }),
  },

  // Streaming & OBS Studio
  {
    id: "obs_scene",
    category: "streaming",
    titleId: "OBS: Ganti Scene",
    titleEn: "OBS: Switch Scene",
    descId: "Pindah Scene Program / Preview / Studio Transition",
    descEn: "Switch Program/Preview Scene or Studio Transition",
    lucideIcon: "ObsStudio",
    bgColor: "#172233",
    accentColor: "#38bdf8",
    createBinding: () =>
      binding("Scene", "ObsStudio", "#172233", "#38bdf8", {
        type: "obs_action",
        command: { op: "switch_scene", scene_name: "Scene" },
      }),
  },
  {
    id: "obs_action",
    category: "streaming",
    titleId: "OBS: Record / Live Stream",
    titleEn: "OBS: Record / Live Stream",
    descId: "Start/Stop/Pause Recording, Split File, Chapter, Live Stream",
    descEn: "Start/Stop/Pause Recording, Split, Chapter, Go Live",
    lucideIcon: "ObsStudio",
    bgColor: "#271722",
    accentColor: "#ef4444",
    createBinding: () =>
      binding("OBS Rec", "ObsStudio", "#271722", "#ef4444", {
        type: "obs_action",
        command: { op: "toggle_record" },
      }),
  },
  {
    id: "obs_replay",
    category: "streaming",
    titleId: "OBS: Replay Clip & Virtual Cam",
    titleEn: "OBS: Replay & Virtual Cam",
    descId: "Simpan Replay Buffer instan atau toggle Virtual Camera",
    descEn: "Instant Save Replay Buffer or Toggle Virtual Camera",
    lucideIcon: "ObsStudio",
    bgColor: "#292116",
    accentColor: "#f59e0b",
    createBinding: () =>
      binding("Save Clip", "ObsStudio", "#292116", "#f59e0b", {
        type: "obs_action",
        command: { op: "save_replay_buffer" },
      }),
  },
  {
    id: "obs_audio",
    category: "streaming",
    titleId: "OBS: Audio Mixer & Volume",
    titleEn: "OBS: Audio Mixer & Volume",
    descId: "Mute, atur volume ±dB (tahan tombol), atau Monitor Audio OBS",
    descEn: "Mute, adjust ±dB gain (hold-to-repeat), or Monitor mode",
    lucideIcon: "ObsStudio",
    bgColor: "#251923",
    accentColor: "#f43f5e",
    createBinding: () =>
      binding("OBS Mic", "ObsStudio", "#251923", "#f43f5e", {
        type: "obs_action",
        command: { op: "toggle_input_mute", input_name: "Mic/Aux" },
      }),
  },
  {
    id: "obs_source_filter",
    category: "streaming",
    titleId: "OBS: Source, Filter & Browser",
    titleEn: "OBS: Source, Filter & Browser",
    descId: "Toggle Webcam/Overlay, Filter (Blur/Voice), Refresh Alert, Teks",
    descEn: "Toggle Source, Filter, Refresh Browser Alert, or Text",
    lucideIcon: "ObsStudio",
    bgColor: "#142622",
    accentColor: "#10b981",
    createBinding: () =>
      binding("OBS Source", "ObsStudio", "#142622", "#10b981", {
        type: "obs_action",
        command: { op: "toggle_scene_item", scene_name: "", item_name: "Webcam" },
      }),
  },
  {
    id: "obs_pro",
    category: "streaming",
    titleId: "OBS: Studio, Media & Hotkey",
    titleEn: "OBS: Studio, Media & Hotkey",
    descId: "Studio Cut, Media Player, Screenshot, Profil, Hotkey, Custom WS",
    descEn: "Studio Cut, Media, Screenshot, Profile, Hotkey & Raw WS",
    lucideIcon: "ObsStudio",
    bgColor: "#221a36",
    accentColor: "#a855f7",
    createBinding: () =>
      binding("Studio Cut", "ObsStudio", "#221a36", "#a855f7", {
        type: "obs_action",
        command: { op: "trigger_transition" },
      }),
  },
  {
    id: "http_webhook",
    category: "streaming",
    titleId: "HTTP Webhook",
    titleEn: "HTTP Webhook",
    descId: "Kirim request HTTP (Home Assistant, Discord, API)",
    descEn: "Send HTTP GET/POST request to APIs or Smart Home",
    lucideIcon: "Webhook",
    bgColor: "#19252d",
    accentColor: "#06b6d4",
    createBinding: () =>
      binding("Webhook", "Webhook", "#19252d", "#06b6d4", {
        type: "http_webhook",
        method: "POST",
        url: "",
        headers: [],
        body: null,
      }),
  },
];

export const COLOR_PRESETS = [
  { name: "Obsidian Cyan", bg: "#172230", accent: "#38bdf8" },
  { name: "Indigo Pulse", bg: "#1d1f38", accent: "#6366f1" },
  { name: "Violet Glow", bg: "#221a36", accent: "#a855f7" },
  { name: "Rose Crimson", bg: "#291720", accent: "#f43f5e" },
  { name: "Emerald Mint", bg: "#142622", accent: "#10b981" },
  { name: "Amber Gold", bg: "#292116", accent: "#f59e0b" },
  { name: "Teal Wave", bg: "#142629", accent: "#14b8a6" },
  { name: "Fuchsia Neon", bg: "#29182e", accent: "#e879f9" },
  { name: "Slate Graphite", bg: "#1d2028", accent: "#94a3b8" },
];

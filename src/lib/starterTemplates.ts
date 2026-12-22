import type { Action, KeyBinding, NumpadKey, Profile } from "../types/deck";

export interface StarterTemplatePreset {
  id: string;
  category: "streaming" | "editing" | "gaming" | "coding" | "design";
  nameEn: string;
  nameId: string;
  descEn: string;
  descId: string;
  icon: string;
  accentColor: string;
  bgColor: string;
  suggestedApps: string[];
  highlightsEn: string[];
  highlightsId: string[];
  buildProfile: (includeLinkedApps: boolean) => Profile;
}

function key(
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

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export const STARTER_TEMPLATES: StarterTemplatePreset[] = [
  {
    id: "obs-streamer-pro",
    category: "streaming",
    nameEn: "OBS Streamer Pro",
    nameId: "OBS Streamer Pro",
    descEn:
      "2-page broadcast deck: Live REC/Stream timers, Scenes, Studio Cut, Replay Clip, Webcam & Alert Refresh + Audio & Soundboard page.",
    descId:
      "Deck siaran 2 halaman: Timer Live REC/Stream, Scene, Studio Cut, Simpan Replay, Webcam & Refresh Alert + halaman Audio & Soundboard.",
    icon: "ObsStudio",
    accentColor: "#ef4444",
    bgColor: "#2a171c",
    suggestedApps: ["obs64.exe"],
    highlightsEn: [
      "OBS Rec & Live (Live Timer)",
      "Save Replay & Pause Rec",
      "Main / BRB / Starting Scenes",
      "Refresh Alerts & Toggle Cam",
      "Page 2: Music ±dB + Soundboard",
    ],
    highlightsId: [
      "OBS Rec & Live (Timer Live)",
      "Simpan Replay & Jeda Rec",
      "Scene Utama / BRB / Starting",
      "Refresh Alert & Toggle Cam",
      "Hal 2: Musik ±dB + Soundboard",
    ],
    buildProfile: (includeLinkedApps) => {
      const page1: Partial<Record<NumpadKey, KeyBinding>> = {
        Divide: key("Main Scene", "ObsStudio", "#162436", "#38bdf8", {
          type: "obs_action",
          command: { op: "switch_scene", scene_name: "Main" },
        }),
        Multiply: key("BRB Scene", "ObsStudio", "#231d36", "#a855f7", {
          type: "obs_action",
          command: { op: "switch_scene", scene_name: "BRB" },
        }),
        Subtract: key("Start Scn", "ObsStudio", "#152626", "#2dd4bf", {
          type: "obs_action",
          command: { op: "switch_scene", scene_name: "Starting Soon" },
        }),
        Num7: key("OBS Rec", "ObsStudio", "#2a171c", "#ef4444", {
          type: "obs_action",
          command: { op: "toggle_record" },
        }),
        Num8: key("OBS Live", "ObsStudio", "#26192e", "#c084fc", {
          type: "obs_action",
          command: { op: "toggle_stream" },
        }),
        Num9: key("Save Clip", "ObsStudio", "#292116", "#f59e0b", {
          type: "obs_action",
          command: { op: "save_replay_buffer" },
        }),
        Add: key("Studio Cut", "Sparkles", "#16262e", "#22d3ee", {
          type: "obs_action",
          command: { op: "trigger_transition" },
        }),
        Num4: key("OBS Mic", "Mic", "#251923", "#f43f5e", {
          type: "obs_action",
          command: { op: "toggle_input_mute", input_name: "Mic/Aux" },
        }),
        Num5: key("Webcam", "Eye", "#142622", "#10b981", {
          type: "obs_action",
          command: { op: "toggle_scene_item", scene_name: "", item_name: "Webcam" },
        }),
        Num6: key("Virtual Cam", "Camera", "#142629", "#14b8a6", {
          type: "obs_action",
          command: { op: "toggle_virtual_cam" },
        }),
        Num1: key("Pause Rec", "Pause", "#262118", "#fbbf24", {
          type: "obs_action",
          command: { op: "toggle_record_pause" },
        }),
        Num2: key("Refresh Alert", "RefreshCw", "#1b1d33", "#818cf8", {
          type: "obs_action",
          command: { op: "refresh_browser_source", input_name: "Alerts" },
        }),
        Num3: key("OBS Shot", "Image", "#172230", "#60a5fa", {
          type: "obs_action",
          command: { op: "take_source_screenshot", source_name: "", file_path: null },
        }),
        Enter: key("Split Rec", "Scissors", "#29182e", "#e879f9", {
          type: "obs_action",
          command: { op: "split_record_file" },
        }),
        Num0: key("Audio / SFX →", "ArrowRightCircle", "#19232e", "#34d399", {
          type: "switch_page",
          target: { mode: "next" },
        }),
        Decimal: key("Overlay", "LayoutGrid", "#1f1b33", "#a855f7", {
          type: "toggle_hud",
        }),
      };

      const page2: Partial<Record<NumpadKey, KeyBinding>> = {
        Divide: key("Mute Mic", "Mic", "#251923", "#f43f5e", {
          type: "audio_control",
          command: "toggle_mic_mute",
          step: null,
          value: null,
          target: { kind: "master" },
        }),
        Multiply: key("Mixer App", "SlidersHorizontal", "#142624", "#10b981", {
          type: "audio_control",
          command: "cycle_mixer_target",
          step: null,
          value: null,
          target: { kind: "mixer_active" },
        }),
        Subtract: key("Vol -", "Volume1", "#172230", "#38bdf8", {
          type: "audio_control",
          command: "volume_down",
          step: 4,
          value: null,
          target: { kind: "mixer_active" },
        }, true),
        Add: key("Vol +", "Volume2", "#172536", "#0ea5e9", {
          type: "audio_control",
          command: "volume_up",
          step: 4,
          value: null,
          target: { kind: "mixer_active" },
        }, true),
        Num7: key("OBS Vol -", "Volume1", "#1b1d30", "#818cf8", {
          type: "obs_action",
          command: { op: "adjust_input_volume", input_name: "Desktop Audio", delta_db: -3 },
        }, true),
        Num8: key("Duck -18dB", "AudioLines", "#1f1d33", "#a78bfa", {
          type: "obs_action",
          command: { op: "set_input_volume", input_name: "Desktop Audio", volume_db: -18 },
        }),
        Num9: key("OBS Vol +", "Volume2", "#1b1d30", "#818cf8", {
          type: "obs_action",
          command: { op: "adjust_input_volume", input_name: "Desktop Audio", delta_db: 3 },
        }, true),
        Num4: key("SFX 1", "Music", "#261b2a", "#f472b6", {
          type: "play_sound",
          file_path: "",
          volume: 0.9,
          stop_previous: false,
          output_device: null,
        }),
        Num5: key("SFX 2", "Flame", "#291d19", "#f59e0b", {
          type: "play_sound",
          file_path: "",
          volume: 0.9,
          stop_previous: false,
          output_device: null,
        }),
        Num6: key("SFX 3", "Zap", "#16262e", "#22d3ee", {
          type: "play_sound",
          file_path: "",
          volume: 0.9,
          stop_previous: false,
          output_device: null,
        }),
        Num1: key("Prev", "SkipBack", "#1d1f36", "#818cf8", {
          type: "media_control",
          command: "previous",
        }),
        Num2: key("Play/Pause", "Play", "#1d1f38", "#6366f1", {
          type: "media_control",
          command: "play_pause",
        }),
        Num3: key("Next", "SkipForward", "#1d1f36", "#818cf8", {
          type: "media_control",
          command: "next",
        }),
        Enter: key("Stop SFX", "Square", "#261a20", "#f43f5e", {
          type: "stop_all_sounds",
        }),
        Num0: key("← Live Deck", "ArrowLeftCircle", "#19232e", "#38bdf8", {
          type: "switch_page",
          target: { mode: "previous" },
        }),
        Decimal: key("Mute Spk", "VolumeX", "#271c22", "#fb7185", {
          type: "audio_control",
          command: "toggle_speaker_mute",
          step: null,
          value: null,
          target: { kind: "mixer_active" },
        }),
      };

      return {
        id: uid("profile"),
        name: "OBS Streamer Pro",
        icon: "ObsStudio",
        pages: [
          { id: uid("page"), name: "Live Production", bindings: page1 },
          { id: uid("page"), name: "Audio & SFX", bindings: page2 },
        ],
        folders: {},
        linked_apps: includeLinkedApps ? ["obs64.exe"] : [],
      };
    },
  },
  {
    id: "video-editor",
    category: "editing",
    nameEn: "Video Editor (CapCut / Premiere)",
    nameId: "Video Editor (CapCut / Premiere)",
    descEn:
      "Fast timeline cutting deck: Split clip, Ripple Delete, Frame step, Timeline Zoom, Markers, Undo/Redo, Save & Export.",
    descId:
      "Deck editing timeline cepat: Potong klip (Split), Hapus cepat, Geser frame, Zoom timeline, Marker, Undo/Redo, Simpan & Export.",
    icon: "Film",
    accentColor: "#a855f7",
    bgColor: "#221a36",
    suggestedApps: ["capcut.exe", "adobe premiere pro.exe", "resolve.exe"],
    highlightsEn: [
      "Split Clip (Ctrl+B) & Delete",
      "Frame Prev / Next + Play/Pause",
      "Timeline Zoom In / Zoom Out",
      "Undo / Redo + Marker (M)",
      "Quick Save & Export (Ctrl+M)",
    ],
    highlightsId: [
      "Potong Klip (Ctrl+B) & Hapus",
      "Geser Frame + Play/Pause",
      "Zoom In / Zoom Out Timeline",
      "Undo / Redo + Tambah Marker",
      "Simpan Cepat & Export (Ctrl+M)",
    ],
    buildProfile: (includeLinkedApps) => {
      const bindings: Partial<Record<NumpadKey, KeyBinding>> = {
        Divide: key("Undo", "CornerUpLeft", "#1d1f36", "#818cf8", {
          type: "hotkey",
          keys: ["Ctrl", "Z"],
        }),
        Multiply: key("Redo", "RefreshCw", "#1f1d33", "#a78bfa", {
          type: "hotkey",
          keys: ["Ctrl", "Shift", "Z"],
        }),
        Subtract: key("Zoom -", "Search", "#172230", "#38bdf8", {
          type: "hotkey",
          keys: ["Ctrl", "-"],
        }, true),
        Add: key("Zoom +", "Plus", "#172536", "#0ea5e9", {
          type: "hotkey",
          keys: ["Ctrl", "="],
        }, true),
        Num7: key("Prev Frame", "SkipBack", "#1b1d30", "#818cf8", {
          type: "hotkey",
          keys: ["Left"],
        }, true),
        Num8: key("Play/Pause", "Play", "#221a36", "#a855f7", {
          type: "hotkey",
          keys: ["Space"],
        }),
        Num9: key("Next Frame", "SkipForward", "#1b1d30", "#818cf8", {
          type: "hotkey",
          keys: ["Right"],
        }, true),
        Num4: key("Split Cut", "Scissors", "#291720", "#f43f5e", {
          type: "hotkey",
          keys: ["Ctrl", "B"],
        }),
        Num5: key("Delete", "Trash2", "#291d19", "#f59e0b", {
          type: "hotkey",
          keys: ["Delete"],
        }),
        Num6: key("Marker", "Bookmark", "#142622", "#10b981", {
          type: "hotkey",
          keys: ["M"],
        }),
        Num1: key("Copy", "Copy", "#16262e", "#22d3ee", {
          type: "hotkey",
          keys: ["Ctrl", "C"],
        }),
        Num2: key("Paste", "Clipboard", "#16262e", "#2dd4bf", {
          type: "hotkey",
          keys: ["Ctrl", "V"],
        }),
        Num3: key("Save", "Save", "#182534", "#60a5fa", {
          type: "hotkey",
          keys: ["Ctrl", "S"],
        }),
        Enter: key("Export", "Upload", "#29182e", "#e879f9", {
          type: "hotkey",
          keys: ["Ctrl", "M"],
        }),
        Num0: key("Fit Timeline", "Maximize2", "#1a2426", "#34d399", {
          type: "hotkey",
          keys: ["Shift", "Z"],
        }),
        Decimal: key("Mute Spk", "VolumeX", "#271c22", "#fb7185", {
          type: "audio_control",
          command: "toggle_speaker_mute",
          step: null,
          value: null,
          target: { kind: "mixer_active" },
        }),
      };

      return {
        id: uid("profile"),
        name: "Video Editor",
        icon: "Film",
        pages: [{ id: uid("page"), name: "Timeline", bindings }],
        folders: {},
        linked_apps: includeLinkedApps
          ? ["capcut.exe", "adobe premiere pro.exe", "resolve.exe"]
          : [],
      };
    },
  },
  {
    id: "discord-gaming",
    category: "gaming",
    nameEn: "Discord & Gaming",
    nameId: "Discord & Gaming",
    descEn:
      "Voice chat & gaming deck: Mic Mute, Discord Mute/Deafen, App Volume Mixer cycle, Instant Replay Clip, SFX & Media controls.",
    descId:
      "Deck gaming & voice chat: Mute Mic, Discord Mute/Deafen, Ganti Target Volume App, Simpan Klip Replay, Soundboard SFX & kontrol musik.",
    icon: "Gamepad2",
    accentColor: "#6366f1",
    bgColor: "#1d1f38",
    suggestedApps: ["discord.exe"],
    highlightsEn: [
      "Windows Mic Mute + Discord Mute/Deafen",
      "Cycle App Volume Mixer (Game/Spotify/Discord)",
      "Save Instant Replay (OBS / Alt+F10)",
      "Soundboard SFX + Stop All SFX",
      "Media Controls & Overlay HUD Toggle",
    ],
    highlightsId: [
      "Mute Mic Windows + Discord Mute/Deafen",
      "Ganti Target Mixer (Game/Spotify/Discord)",
      "Simpan Klip Replay (OBS / Alt+F10)",
      "Soundboard SFX + Stop Semua SFX",
      "Kontrol Media & Toggle Overlay HUD",
    ],
    buildProfile: (includeLinkedApps) => {
      const bindings: Partial<Record<NumpadKey, KeyBinding>> = {
        Divide: key("Discord Mute", "MicOff", "#1d1f38", "#818cf8", {
          type: "hotkey",
          keys: ["Ctrl", "Shift", "M"],
        }),
        Multiply: key("Mic Live", "Mic", "#251923", "#f43f5e", {
          type: "audio_control",
          command: "toggle_mic_mute",
          step: null,
          value: null,
          target: { kind: "master" },
        }),
        Subtract: key("Vol -", "Volume1", "#172230", "#38bdf8", {
          type: "audio_control",
          command: "volume_down",
          step: 4,
          value: null,
          target: { kind: "mixer_active" },
        }, true),
        Add: key("Vol +", "Volume2", "#172536", "#0ea5e9", {
          type: "audio_control",
          command: "volume_up",
          step: 4,
          value: null,
          target: { kind: "mixer_active" },
        }, true),
        Num7: key("Prev", "SkipBack", "#1b1d30", "#818cf8", {
          type: "media_control",
          command: "previous",
        }),
        Num8: key("Play/Pause", "Play", "#1d1f38", "#6366f1", {
          type: "media_control",
          command: "play_pause",
        }),
        Num9: key("Next", "SkipForward", "#1b1d30", "#818cf8", {
          type: "media_control",
          command: "next",
        }),
        Num4: key("Deafen", "Headphones", "#221a36", "#a855f7", {
          type: "hotkey",
          keys: ["Ctrl", "Shift", "D"],
        }),
        Num5: key("Mixer App", "SlidersHorizontal", "#142624", "#10b981", {
          type: "audio_control",
          command: "cycle_mixer_target",
          step: null,
          value: null,
          target: { kind: "mixer_active" },
        }),
        Num6: key("Mute App", "VolumeX", "#271c22", "#fb7185", {
          type: "audio_control",
          command: "toggle_speaker_mute",
          step: null,
          value: null,
          target: { kind: "mixer_active" },
        }),
        Num1: key("Save Clip", "Flame", "#292116", "#f59e0b", {
          type: "hotkey",
          keys: ["Alt", "F10"],
        }),
        Num2: key("Screenshot", "Camera", "#162726", "#10b981", {
          type: "system_power",
          command: "screenshot",
        }),
        Num3: key("OBS Clip", "ObsStudio", "#2a171c", "#ef4444", {
          type: "obs_action",
          command: { op: "save_replay_buffer" },
        }),
        Enter: key("SFX Meme", "Music", "#261b2a", "#f472b6", {
          type: "play_sound",
          file_path: "",
          volume: 0.9,
          stop_previous: false,
          output_device: null,
        }),
        Num0: key("Overlay", "LayoutGrid", "#1f1b33", "#a855f7", {
          type: "toggle_hud",
        }),
        Decimal: key("Stop SFX", "Square", "#261a20", "#f43f5e", {
          type: "stop_all_sounds",
        }),
      };

      return {
        id: uid("profile"),
        name: "Discord & Gaming",
        icon: "Gamepad2",
        pages: [{ id: uid("page"), name: "Gaming", bindings }],
        folders: {},
        linked_apps: includeLinkedApps ? ["discord.exe"] : [],
      };
    },
  },
  {
    id: "developer-pro",
    category: "coding",
    nameEn: "Developer Pro (VS Code)",
    nameId: "Developer Pro (VS Code)",
    descEn:
      "Coding productivity deck: Command Palette, Quick Open, Format, Comment, Terminal, Global Search, Rename, Go Definition & Split View.",
    descId:
      "Deck produktivitas coding: Command Palette, Quick Open, Format kode, Komentar, Terminal, Global Search, Rename & Split Editor.",
    icon: "Code2",
    accentColor: "#38bdf8",
    bgColor: "#172230",
    suggestedApps: ["code.exe"],
    highlightsEn: [
      "Command Palette & Quick File Open",
      "Format Code & Toggle Comment",
      "Integrated Terminal & Windows Terminal",
      "Rename Symbol (F2) & Go to Definition",
      "Global Search, Save & Split Editor",
    ],
    highlightsId: [
      "Command Palette & Buka File Cepat",
      "Format Kode & Toggle Komentar",
      "Terminal VS Code & Windows Terminal",
      "Rename Symbol (F2) & Go Definition",
      "Cari Global, Simpan & Split Editor",
    ],
    buildProfile: (includeLinkedApps) => {
      const bindings: Partial<Record<NumpadKey, KeyBinding>> = {
        Divide: key("Quick Open", "FileCode", "#172230", "#38bdf8", {
          type: "hotkey",
          keys: ["Ctrl", "P"],
        }),
        Multiply: key("Sidebar", "LayoutGrid", "#1b1d30", "#818cf8", {
          type: "hotkey",
          keys: ["Ctrl", "B"],
        }),
        Subtract: key("Close Tab", "X", "#271c22", "#fb7185", {
          type: "hotkey",
          keys: ["Ctrl", "W"],
        }),
        Add: key("Split View", "Layers", "#142629", "#14b8a6", {
          type: "hotkey",
          keys: ["Ctrl", "\\"],
        }),
        Num7: key("Palette", "Command", "#1a2234", "#38bdf8", {
          type: "hotkey",
          keys: ["Ctrl", "Shift", "P"],
        }),
        Num8: key("Format", "Sparkles", "#1e1c36", "#a78bfa", {
          type: "hotkey",
          keys: ["Shift", "Alt", "F"],
        }),
        Num9: key("Comment", "Code", "#162626", "#34d399", {
          type: "hotkey",
          keys: ["Ctrl", "/"],
        }),
        Num4: key("Save", "Save", "#182534", "#60a5fa", {
          type: "hotkey",
          keys: ["Ctrl", "S"],
        }),
        Num5: key("Term", "Terminal", "#19242e", "#22d3ee", {
          type: "hotkey",
          keys: ["Ctrl", "`"],
        }),
        Num6: key("Search All", "Search", "#241d30", "#c084fc", {
          type: "hotkey",
          keys: ["Ctrl", "Shift", "F"],
        }),
        Num1: key("Rename", "Edit3", "#262118", "#f59e0b", {
          type: "hotkey",
          keys: ["F2"],
        }),
        Num2: key("Go Def", "Compass", "#142622", "#10b981", {
          type: "hotkey",
          keys: ["F12"],
        }),
        Num3: key("Win Term", "Terminal", "#161f29", "#2dd4bf", {
          type: "open_app",
          path: "wt.exe",
          args: [],
          working_dir: null,
        }),
        Enter: key("Run Debug", "Rocket", "#221a36", "#e879f9", {
          type: "hotkey",
          keys: ["F5"],
        }),
        Num0: key("Play/Pause", "Play", "#1d1f38", "#6366f1", {
          type: "media_control",
          command: "play_pause",
        }),
        Decimal: key("Mute Mic", "Mic", "#251923", "#f43f5e", {
          type: "audio_control",
          command: "toggle_mic_mute",
          step: null,
          value: null,
          target: { kind: "master" },
        }),
      };

      return {
        id: uid("profile"),
        name: "Developer Pro",
        icon: "Code2",
        pages: [{ id: uid("page"), name: "VS Code", bindings }],
        folders: {},
        linked_apps: includeLinkedApps ? ["code.exe"] : [],
      };
    },
  },
  {
    id: "designer-studio",
    category: "design",
    nameEn: "Designer (Figma / Photoshop)",
    nameId: "Desainer (Figma / Photoshop)",
    descEn:
      "Creative canvas shortcuts: Undo/Redo, Zoom In/Out, Fit Canvas, Group/Ungroup, Duplicate, Export Asset & Screenshot.",
    descId:
      "Shortcut kanvas desain: Undo/Redo, Zoom In/Out, Fit Layar, Group/Ungroup, Duplikat, Export Aset & Screenshot cepat.",
    icon: "Palette",
    accentColor: "#f472b6",
    bgColor: "#261b2a",
    suggestedApps: ["figma.exe", "photoshop.exe"],
    highlightsEn: [
      "Undo / Redo & Duplicate (Ctrl+D)",
      "Zoom In / Out, Fit Screen & 100%",
      "Group (Ctrl+G) & Ungroup",
      "Quick Export (Ctrl+Shift+E)",
      "Screenshot & Music Controls",
    ],
    highlightsId: [
      "Undo / Redo & Duplikat (Ctrl+D)",
      "Zoom In / Out, Fit Layar & 100%",
      "Group (Ctrl+G) & Ungroup",
      "Export Cepat (Ctrl+Shift+E)",
      "Screenshot & Kontrol Musik",
    ],
    buildProfile: (includeLinkedApps) => {
      const bindings: Partial<Record<NumpadKey, KeyBinding>> = {
        Divide: key("Undo", "CornerUpLeft", "#1d1f36", "#818cf8", {
          type: "hotkey",
          keys: ["Ctrl", "Z"],
        }),
        Multiply: key("Redo", "RefreshCw", "#1f1d33", "#a78bfa", {
          type: "hotkey",
          keys: ["Ctrl", "Shift", "Z"],
        }),
        Subtract: key("Zoom -", "Search", "#172230", "#38bdf8", {
          type: "hotkey",
          keys: ["Ctrl", "-"],
        }, true),
        Add: key("Zoom +", "Plus", "#172536", "#0ea5e9", {
          type: "hotkey",
          keys: ["Ctrl", "="],
        }, true),
        Num7: key("Fit View", "Monitor", "#142629", "#14b8a6", {
          type: "hotkey",
          keys: ["Ctrl", "0"],
        }),
        Num8: key("Zoom 100%", "Eye", "#16262e", "#22d3ee", {
          type: "hotkey",
          keys: ["Ctrl", "1"],
        }),
        Num9: key("Duplicate", "Copy", "#261b2a", "#f472b6", {
          type: "hotkey",
          keys: ["Ctrl", "D"],
        }),
        Num4: key("Group", "Layers", "#221a36", "#a855f7", {
          type: "hotkey",
          keys: ["Ctrl", "G"],
        }),
        Num5: key("Ungroup", "Scissors", "#29182e", "#e879f9", {
          type: "hotkey",
          keys: ["Ctrl", "Shift", "G"],
        }),
        Num6: key("Hide UI", "EyeOff", "#1b1d30", "#818cf8", {
          type: "hotkey",
          keys: ["Ctrl", "\\"],
        }),
        Num1: key("Copy", "Copy", "#16262e", "#22d3ee", {
          type: "hotkey",
          keys: ["Ctrl", "C"],
        }),
        Num2: key("Paste", "Clipboard", "#16262e", "#2dd4bf", {
          type: "hotkey",
          keys: ["Ctrl", "V"],
        }),
        Num3: key("Save", "Save", "#182534", "#60a5fa", {
          type: "hotkey",
          keys: ["Ctrl", "S"],
        }),
        Enter: key("Export", "Download", "#142622", "#10b981", {
          type: "hotkey",
          keys: ["Ctrl", "Shift", "E"],
        }),
        Num0: key("Screenshot", "Camera", "#162726", "#34d399", {
          type: "system_power",
          command: "screenshot",
        }),
        Decimal: key("Play/Pause", "Play", "#1d1f38", "#6366f1", {
          type: "media_control",
          command: "play_pause",
        }),
      };

      return {
        id: uid("profile"),
        name: "Designer Studio",
        icon: "Palette",
        pages: [{ id: uid("page"), name: "Canvas", bindings }],
        folders: {},
        linked_apps: includeLinkedApps ? ["figma.exe", "photoshop.exe"] : [],
      };
    },
  },
];

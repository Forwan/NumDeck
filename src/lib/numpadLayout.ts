import type { AppSettings, CustomTriggerKey, KeyboardSettings, NumpadKey } from "../types/deck";

export interface NumpadKeySpec {
  key: NumpadKey;
  shortCap: string;
  fullName: string;
  colStart: number;
  colSpan: number;
  rowStart: number;
  rowSpan: number;
}

/**
 * Physical 4x5 Windows Numpad layout with true multi-cell spans
 * for `+` (2 rows), `Enter` (2 rows), and `0` (2 columns).
 */
export const NUMPAD_LAYOUT: NumpadKeySpec[] = [
  { key: "NumLock", shortCap: "NUM", fullName: "Num Lock", colStart: 1, colSpan: 1, rowStart: 1, rowSpan: 1 },
  { key: "Divide", shortCap: "/", fullName: "Numpad /", colStart: 2, colSpan: 1, rowStart: 1, rowSpan: 1 },
  { key: "Multiply", shortCap: "*", fullName: "Numpad *", colStart: 3, colSpan: 1, rowStart: 1, rowSpan: 1 },
  { key: "Subtract", shortCap: "-", fullName: "Numpad -", colStart: 4, colSpan: 1, rowStart: 1, rowSpan: 1 },

  { key: "Num7", shortCap: "7", fullName: "Numpad 7", colStart: 1, colSpan: 1, rowStart: 2, rowSpan: 1 },
  { key: "Num8", shortCap: "8", fullName: "Numpad 8", colStart: 2, colSpan: 1, rowStart: 2, rowSpan: 1 },
  { key: "Num9", shortCap: "9", fullName: "Numpad 9", colStart: 3, colSpan: 1, rowStart: 2, rowSpan: 1 },
  { key: "Add", shortCap: "+", fullName: "Numpad +", colStart: 4, colSpan: 1, rowStart: 2, rowSpan: 2 },

  { key: "Num4", shortCap: "4", fullName: "Numpad 4", colStart: 1, colSpan: 1, rowStart: 3, rowSpan: 1 },
  { key: "Num5", shortCap: "5", fullName: "Numpad 5", colStart: 2, colSpan: 1, rowStart: 3, rowSpan: 1 },
  { key: "Num6", shortCap: "6", fullName: "Numpad 6", colStart: 3, colSpan: 1, rowStart: 3, rowSpan: 1 },

  { key: "Num1", shortCap: "1", fullName: "Numpad 1", colStart: 1, colSpan: 1, rowStart: 4, rowSpan: 1 },
  { key: "Num2", shortCap: "2", fullName: "Numpad 2", colStart: 2, colSpan: 1, rowStart: 4, rowSpan: 1 },
  { key: "Num3", shortCap: "3", fullName: "Numpad 3", colStart: 3, colSpan: 1, rowStart: 4, rowSpan: 1 },
  { key: "Enter", shortCap: "ENT", fullName: "Numpad Enter", colStart: 4, colSpan: 1, rowStart: 4, rowSpan: 2 },

  { key: "Num0", shortCap: "0", fullName: "Numpad 0", colStart: 1, colSpan: 2, rowStart: 5, rowSpan: 1 },
  { key: "Decimal", shortCap: ".", fullName: "Numpad .", colStart: 3, colSpan: 1, rowStart: 5, rowSpan: 1 },
];

export const NUMPAD_KEY_MAP: Record<NumpadKey, NumpadKeySpec> = Object.fromEntries(
  NUMPAD_LAYOUT.map((spec) => [spec.key, spec])
) as Record<NumpadKey, NumpadKeySpec>;

export const DEFAULT_KEYBOARD_SETTINGS: KeyboardSettings = {
  mode: "all_keyboards",
  target_device_id: null,
  target_vid_pid: null,
  target_device_name: null,
  dedicated_ignore_numlock: true,
  custom_triggers: {},
};

export function getKeyboardSettings(settings: AppSettings): KeyboardSettings {
  return {
    ...DEFAULT_KEYBOARD_SETTINGS,
    ...(settings.keyboard ?? {}),
    custom_triggers: settings.keyboard?.custom_triggers ?? {},
  };
}

/**
 * Matches Rust `AppState::is_numlock_slot_free()`: true when `NumLock` slot can hold
 * a regular shortcut binding (17th button) instead of being reserved as Deck toggle.
 */
export function isNumLockSlotFree(settings: AppSettings): boolean {
  const kb = getKeyboardSettings(settings);
  if (settings.toggle_mode === "custom_hotkey" || settings.toggle_mode === "always_on") {
    return true;
  }
  if (kb.mode === "specific_device" && kb.dedicated_ignore_numlock) {
    return true;
  }
  return Boolean(kb.custom_triggers.NumLock);
}

export function getSlotTriggerCap(key: NumpadKey, settings: AppSettings): {
  label: string;
  isCustom: boolean;
} {
  const custom = getKeyboardSettings(settings).custom_triggers[key];
  if (custom) {
    return { label: custom.label, isCustom: true };
  }
  return { label: NUMPAD_KEY_MAP[key].shortCap, isCustom: false };
}

export interface TriggerLayoutPreset {
  id: string;
  titleId: string;
  titleEn: string;
  descId: string;
  descEn: string;
  triggers: Partial<Record<NumpadKey, CustomTriggerKey>>;
}

const tk = (vk: number, label: string, extended = false, scan = 0): CustomTriggerKey => ({
  vk,
  scan,
  extended,
  label,
});

export const TRIGGER_LAYOUT_PRESETS: TriggerLayoutPreset[] = [
  {
    id: "numpad",
    titleId: "Numpad Standar (17 Tombol)",
    titleEn: "Standard Numpad (17 Keys)",
    descId: "Cocok untuk keyboard full-size atau Numpad eksternal USB/Wireless.",
    descEn: "Best for full-size keyboards or external USB/Wireless Numpads.",
    triggers: {},
  },
  {
    id: "left_block",
    titleId: "Keyboard Lain — Blok Kiri (1–4, Q–R, A–F, Z–V)",
    titleEn: "2nd Keyboard — Left Block (1–4, Q–R, A–F, Z–V)",
    descId: "Ubah sisi kiri keyboard kedua (tanpa Numpad / TKL / 60%) menjadi grid Deck 4×5.",
    descEn: "Turn the left side of a 2nd/TKL/60% keyboard into a 4×5 Deck grid.",
    triggers: {
      NumLock: tk(0x31, "1"),
      Divide: tk(0x32, "2"),
      Multiply: tk(0x33, "3"),
      Subtract: tk(0x34, "4"),
      Num7: tk(0x51, "Q"),
      Num8: tk(0x57, "W"),
      Num9: tk(0x45, "E"),
      Add: tk(0x52, "R"),
      Num4: tk(0x41, "A"),
      Num5: tk(0x53, "S"),
      Num6: tk(0x44, "D"),
      Num1: tk(0x5a, "Z"),
      Num2: tk(0x58, "X"),
      Num3: tk(0x43, "C"),
      Enter: tk(0x46, "F"),
      Num0: tk(0x20, "SPC"),
      Decimal: tk(0x56, "V"),
    },
  },
  {
    id: "fn_keys",
    titleId: "Tombol Fungsi (F1–F12 + Navigasi)",
    titleEn: "Function Row (F1–F12 + Nav Keys)",
    descId: "Pakai baris F1–F12 & Ins/Home/PgUp/End/PgDn — aman tanpa mengetik huruf.",
    descEn: "Uses F1–F12 & navigation keys — won't type stray characters.",
    triggers: {
      NumLock: tk(0x70, "F1"),
      Divide: tk(0x71, "F2"),
      Multiply: tk(0x72, "F3"),
      Subtract: tk(0x73, "F4"),
      Num7: tk(0x74, "F5"),
      Num8: tk(0x75, "F6"),
      Num9: tk(0x76, "F7"),
      Add: tk(0x77, "F8"),
      Num4: tk(0x78, "F9"),
      Num5: tk(0x79, "F10"),
      Num6: tk(0x7a, "F11"),
      Num1: tk(0x7b, "F12"),
      Num2: tk(0x2d, "INS", true),
      Num3: tk(0x24, "HOME", true),
      Enter: tk(0x21, "PGUP", true),
      Num0: tk(0x23, "END", true),
      Decimal: tk(0x22, "PGDN", true),
    },
  },
  {
    id: "macro_f13",
    titleId: "Macro Pad / QMK (F13–F24 + Navigasi)",
    titleEn: "Macro Pad / QMK (F13–F24 + Nav)",
    descId: "Khusus macro pad atau keyboard programmable QMK/VIA dengan tombol F13–F24.",
    descEn: "For macro pads or QMK/VIA keyboards sending F13–F24.",
    triggers: {
      NumLock: tk(0x7c, "F13"),
      Divide: tk(0x7d, "F14"),
      Multiply: tk(0x7e, "F15"),
      Subtract: tk(0x7f, "F16"),
      Num7: tk(0x80, "F17"),
      Num8: tk(0x81, "F18"),
      Num9: tk(0x82, "F19"),
      Add: tk(0x83, "F20"),
      Num4: tk(0x84, "F21"),
      Num5: tk(0x85, "F22"),
      Num6: tk(0x86, "F23"),
      Num1: tk(0x87, "F24"),
      Num2: tk(0x2d, "INS", true),
      Num3: tk(0x24, "HOME", true),
      Enter: tk(0x21, "PGUP", true),
      Num0: tk(0x23, "END", true),
      Decimal: tk(0x22, "PGDN", true),
    },
  },
];

export function detectActiveTriggerPresetId(
  customTriggers: Partial<Record<NumpadKey, CustomTriggerKey>>
): string {
  const keys = Object.keys(customTriggers) as NumpadKey[];
  if (keys.length === 0) return "numpad";
  for (const preset of TRIGGER_LAYOUT_PRESETS) {
    if (preset.id === "numpad") continue;
    const presetKeys = Object.keys(preset.triggers) as NumpadKey[];
    if (presetKeys.length !== keys.length) continue;
    const allMatch = presetKeys.every((k) => {
      const a = customTriggers[k];
      const b = preset.triggers[k];
      return a && b && a.vk === b.vk && Boolean(a.extended) === Boolean(b.extended);
    });
    if (allMatch) return preset.id;
  }
  return "custom";
}

export type DeckVisualLayout = "numpad" | "qwerty_left" | "function_bar" | "uniform_grid";

export interface GridCellPlacement {
  key: NumpadKey;
  colStart: number;
  colSpan: number;
  rowStart: number;
  rowSpan: number;
}

/**
 * 4x5 Left-Hand QWERTY Keyboard visual layout:
 * Row 1: 1  2  3  4
 * Row 2: Q  W  E  R
 * Row 3: A  S  D  F
 * Row 4: Z  X  C  V
 * Row 5: [   SPACE   ]
 */
export const QWERTY_LEFT_LAYOUT: GridCellPlacement[] = [
  { key: "NumLock", colStart: 1, colSpan: 1, rowStart: 1, rowSpan: 1 },
  { key: "Divide", colStart: 2, colSpan: 1, rowStart: 1, rowSpan: 1 },
  { key: "Multiply", colStart: 3, colSpan: 1, rowStart: 1, rowSpan: 1 },
  { key: "Subtract", colStart: 4, colSpan: 1, rowStart: 1, rowSpan: 1 },

  { key: "Num7", colStart: 1, colSpan: 1, rowStart: 2, rowSpan: 1 },
  { key: "Num8", colStart: 2, colSpan: 1, rowStart: 2, rowSpan: 1 },
  { key: "Num9", colStart: 3, colSpan: 1, rowStart: 2, rowSpan: 1 },
  { key: "Add", colStart: 4, colSpan: 1, rowStart: 2, rowSpan: 1 },

  { key: "Num4", colStart: 1, colSpan: 1, rowStart: 3, rowSpan: 1 },
  { key: "Num5", colStart: 2, colSpan: 1, rowStart: 3, rowSpan: 1 },
  { key: "Num6", colStart: 3, colSpan: 1, rowStart: 3, rowSpan: 1 },
  { key: "Enter", colStart: 4, colSpan: 1, rowStart: 3, rowSpan: 1 },

  { key: "Num1", colStart: 1, colSpan: 1, rowStart: 4, rowSpan: 1 },
  { key: "Num2", colStart: 2, colSpan: 1, rowStart: 4, rowSpan: 1 },
  { key: "Num3", colStart: 3, colSpan: 1, rowStart: 4, rowSpan: 1 },
  { key: "Decimal", colStart: 4, colSpan: 1, rowStart: 4, rowSpan: 1 },

  { key: "Num0", colStart: 1, colSpan: 4, rowStart: 5, rowSpan: 1 },
];

/**
 * Function-Row (`F1–F12` or `F13–F24`) + Navigation Cluster (`INS/HOME/PGUP/END/PGDN`)
 * ordered key slots:
 * - Top 12 keys: F1..F12 (or F13..F24)
 * - Bottom 5 keys: INS, HOME, PGUP, END, PGDN
 */
export const FUNCTION_ROW_TOP_KEYS: NumpadKey[] = [
  "NumLock",
  "Divide",
  "Multiply",
  "Subtract",
  "Num7",
  "Num8",
  "Num9",
  "Add",
  "Num4",
  "Num5",
  "Num6",
  "Num1",
];

export const FUNCTION_ROW_NAV_KEYS: NumpadKey[] = [
  "Num2",
  "Num3",
  "Enter",
  "Num0",
  "Decimal",
];

/**
 * Infers the best physical deck visual layout from the user's active trigger key mapping,
 * preserving the preset's hardware shape even if the user tweaks 1–2 individual keys.
 */
export function inferDeckVisualLayout(settings: AppSettings): {
  layout: DeckVisualLayout;
  badgeLabel: string;
} {
  const triggers = getKeyboardSettings(settings).custom_triggers;
  const entries = Object.values(triggers).filter(Boolean) as CustomTriggerKey[];
  if (entries.length === 0) {
    return { layout: "numpad", badgeLabel: "NUMPAD · MK-17" };
  }

  const fnCount = entries.filter((t) => t.vk >= 0x70 && t.vk <= 0x87).length;
  if (fnCount >= 6) {
    const isExtendedMacro = entries.some((t) => t.vk >= 0x7c && t.vk <= 0x87);
    return {
      layout: "function_bar",
      badgeLabel: isExtendedMacro ? "MACRO · F13–F24" : "FUNCTION · F1–F12",
    };
  }

  const alphaNumCount = entries.filter(
    (t) => (t.vk >= 0x30 && t.vk <= 0x39) || (t.vk >= 0x41 && t.vk <= 0x5a)
  ).length;
  if (alphaNumCount >= 6) {
    return { layout: "qwerty_left", badgeLabel: "QWERTY · 17 KEY" };
  }

  if (entries.length >= 8) {
    return { layout: "uniform_grid", badgeLabel: "CUSTOM · 17 KEY" };
  }

  return { layout: "numpad", badgeLabel: "NUMPAD · MK-17" };
}

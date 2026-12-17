import { Keyboard, Plus, X } from "lucide-react";
import { useEffect, useState } from "react";
import { t, type Lang } from "../lib/i18n";
import { tauriApi } from "../lib/tauriApi";

interface HotkeyRecorderProps {
  keys: string[];
  onChange: (keys: string[]) => void;
  lang: Lang;
}

const MODIFIERS = ["Ctrl", "Alt", "Shift", "Win"] as const;

const SPECIAL_KEY_GROUPS: { labelId: string; labelEn: string; keys: string[] }[] = [
  {
    labelId: "Tombol Sistem & Navigasi",
    labelEn: "System & Navigation",
    keys: [
      "Tab",
      "Enter",
      "Space",
      "Esc",
      "Backspace",
      "Delete",
      "Insert",
      "Home",
      "End",
      "PageUp",
      "PageDown",
      "Up",
      "Down",
      "Left",
      "Right",
      "PrintScreen",
      "ScrollLock",
      "Pause",
    ],
  },
  {
    labelId: "Tombol Fungsi (F1–F24)",
    labelEn: "Function Keys (F1–F24)",
    keys: Array.from({ length: 24 }, (_, i) => `F${i + 1}`),
  },
  {
    labelId: "Huruf (A–Z)",
    labelEn: "Letters (A–Z)",
    keys: "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""),
  },
  {
    labelId: "Angka & Simbol",
    labelEn: "Digits & Symbols",
    keys: ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "`", "-", "=", "[", "]", "\\", ";", "'", ",", ".", "/"],
  },
];

const QUICK_SHORTCUT_PRESETS: { labelId: string; labelEn: string; keys: string[] }[] = [
  { labelId: "Win + D (Desktop)", labelEn: "Win + D (Show Desktop)", keys: ["Win", "D"] },
  { labelId: "Win + E (File Explorer)", labelEn: "Win + E (File Explorer)", keys: ["Win", "E"] },
  { labelId: "Win + V (Riwayat Clipboard)", labelEn: "Win + V (Clipboard History)", keys: ["Win", "V"] },
  { labelId: "Win + Tab (Task View)", labelEn: "Win + Tab (Task View)", keys: ["Win", "Tab"] },
  { labelId: "Win + Shift + S (Screenshot)", labelEn: "Win + Shift + S (Screenshot)", keys: ["Win", "Shift", "S"] },
  { labelId: "Win + . (Panel Emoji)", labelEn: "Win + . (Emoji Picker)", keys: ["Win", "."] },
  { labelId: "Alt + Tab (Ganti Aplikasi)", labelEn: "Alt + Tab (Switch App)", keys: ["Alt", "Tab"] },
  { labelId: "Alt + F4 (Tutup Jendela)", labelEn: "Alt + F4 (Close Window)", keys: ["Alt", "F4"] },
  { labelId: "Ctrl + Shift + Esc (Task Manager)", labelEn: "Ctrl + Shift + Esc (Task Manager)", keys: ["Ctrl", "Shift", "Esc"] },
  { labelId: "Ctrl + Shift + M (Mute Discord/Teams)", labelEn: "Ctrl + Shift + M (Mute Discord/Teams)", keys: ["Ctrl", "Shift", "M"] },
  { labelId: "Ctrl + C (Salin)", labelEn: "Ctrl + C (Copy)", keys: ["Ctrl", "C"] },
  { labelId: "Ctrl + V (Tempel)", labelEn: "Ctrl + V (Paste)", keys: ["Ctrl", "V"] },
  { labelId: "Ctrl + Z (Undo)", labelEn: "Ctrl + Z (Undo)", keys: ["Ctrl", "Z"] },
  { labelId: "Ctrl + W (Tutup Tab)", labelEn: "Ctrl + W (Close Tab)", keys: ["Ctrl", "W"] },
  { labelId: "Ctrl + Tab (Tab Berikutnya)", labelEn: "Ctrl + Tab (Next Tab)", keys: ["Ctrl", "Tab"] },
  { labelId: "PrintScreen", labelEn: "PrintScreen", keys: ["PrintScreen"] },
];

function isModifierKey(k: string): boolean {
  return MODIFIERS.some((m) => m.toLowerCase() === k.toLowerCase());
}

function orderCombo(mods: string[], mainKey: string | null): string[] {
  const orderedMods = MODIFIERS.filter((m) =>
    mods.some((x) => x.toLowerCase() === m.toLowerCase())
  );
  return mainKey ? [...orderedMods, mainKey] : [...orderedMods];
}

function normalizeBrowserKey(e: KeyboardEvent): string | null {
  const k = e.key;
  if (["Control", "Alt", "Shift", "Meta"].includes(k)) return null;

  // Prefer physical key code for Digit/Key so Ctrl+Shift+5 records "5" rather than "%"
  if (/^Key([A-Z])$/.test(e.code)) return e.code.slice(3);
  if (/^Digit([0-9])$/.test(e.code)) return e.code.slice(5);

  if (k === " ") return "Space";
  if (k === "Escape") return "Esc";
  if (k === "Enter") return "Enter";
  if (k === "Tab") return "Tab";
  if (k === "Backspace") return "Backspace";
  if (k === "Delete") return "Delete";
  if (k === "Insert") return "Insert";
  if (k === "Home") return "Home";
  if (k === "End") return "End";
  if (k === "PageUp") return "PageUp";
  if (k === "PageDown") return "PageDown";
  if (k === "ArrowUp") return "Up";
  if (k === "ArrowDown") return "Down";
  if (k === "ArrowLeft") return "Left";
  if (k === "ArrowRight") return "Right";
  if (k === "ScrollLock") return "ScrollLock";
  if (k === "Pause") return "Pause";
  if (k === "PrintScreen") return "PrintScreen";
  if (/^F([1-9]|1[0-9]|2[0-4])$/i.test(k)) return k.toUpperCase();
  if (k.length === 1) return k.toUpperCase();
  return k;
}

export function HotkeyRecorder({ keys, onChange, lang }: HotkeyRecorderProps) {
  const [recording, setRecording] = useState(false);

  const activeMods = keys.filter(isModifierKey);
  const currentMainKey = keys.find((k) => !isModifierKey(k)) ?? null;

  useEffect(() => {
    tauriApi.setRecordingHotkey(recording).catch(() => {});
    if (!recording) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const mainKey = normalizeBrowserKey(e);
      if (!mainKey) return;

      const comboMods: string[] = [];
      if (e.ctrlKey) comboMods.push("Ctrl");
      if (e.altKey) comboMods.push("Alt");
      if (e.shiftKey) comboMods.push("Shift");
      if (e.metaKey) comboMods.push("Win");

      onChange(orderCombo(comboMods, mainKey));
      setRecording(false);
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      tauriApi.setRecordingHotkey(false).catch(() => {});
    };
  }, [recording, onChange]);

  const toggleModifier = (mod: (typeof MODIFIERS)[number]) => {
    setRecording(false);
    const has = activeMods.some((m) => m.toLowerCase() === mod.toLowerCase());
    const nextMods = has
      ? activeMods.filter((m) => m.toLowerCase() !== mod.toLowerCase())
      : [...activeMods, mod];
    onChange(orderCombo(nextMods, currentMainKey));
  };

  const selectMainKey = (main: string) => {
    setRecording(false);
    if (!main) {
      onChange(orderCombo(activeMods, null));
      return;
    }
    onChange(orderCombo(activeMods, main));
  };

  return (
    <div className="space-y-1.5">
      {/* Live Recorder Box + Clear */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setRecording((r) => !r)}
          className={[
            "flex flex-1 items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition-all",
            recording
              ? "animate-pulse border-cyan-400 bg-cyan-500/15 text-cyan-200"
              : "border-white/10 bg-[#0b0d14] text-zinc-200 hover:border-white/25",
          ].join(" ")}
        >
          <span className="flex items-center gap-2 truncate">
            <Keyboard size={14} className={recording ? "text-cyan-300" : "text-zinc-500"} />
            {recording ? (
              <span>{t(lang, "recordHotkey")}</span>
            ) : keys.length > 0 ? (
              <span className="flex flex-wrap items-center gap-1">
                {keys.map((k, idx) => (
                  <kbd
                    key={`${k}-${idx}`}
                    className="rounded border border-white/15 bg-white/10 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white"
                  >
                    {k === "Win" ? "⊞ Win" : k}
                  </kbd>
                ))}
              </span>
            ) : (
              <span className="text-zinc-500">{t(lang, "recordHotkey")}</span>
            )}
          </span>
          {recording && (
            <span className="text-[10px] font-semibold uppercase text-cyan-300">REC</span>
          )}
        </button>

        {keys.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setRecording(false);
              onChange([]);
            }}
            title={t(lang, "clear")}
            className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-400 hover:border-rose-500/40 hover:text-rose-300"
          >
            <X size={14} />
          </button>
        )}
      </div>

      {/* Interactive Modifier Toggle Chips (Ctrl / Alt / Shift / Win) + Key & Preset Pickers */}
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="flex items-center gap-1">
          {MODIFIERS.map((mod) => {
            const active = activeMods.some((m) => m.toLowerCase() === mod.toLowerCase());
            return (
              <button
                key={mod}
                type="button"
                onClick={() => toggleModifier(mod)}
                title={
                  lang === "en"
                    ? `Toggle ${mod} modifier`
                    : `Tambah / hapus tombol ${mod}`
                }
                className={`flex items-center gap-0.5 rounded-md border px-2 py-1 font-mono text-[10px] font-semibold transition-all ${
                  active
                    ? "border-sky-500/60 bg-sky-500/20 text-sky-200"
                    : "border-white/10 bg-[#0b0d14] text-zinc-400 hover:border-white/25 hover:text-zinc-200"
                }`}
              >
                {!active && <Plus size={9} className="opacity-70" />}
                <span>{mod === "Win" ? "⊞ Win" : mod}</span>
              </button>
            );
          })}
        </div>

        {/* Manual Main-Key Selector for OS-reserved / unrecordable keys */}
        <select
          value={currentMainKey ?? ""}
          onChange={(e) => selectMainKey(e.target.value)}
          title={
            lang === "en"
              ? "Pick a key manually (for keys OS blocks from recording)"
              : "Pilih tombol utama manual (untuk tombol yang tidak bisa direkam)"
          }
          className="min-w-[108px] flex-1 rounded-md border border-white/10 bg-[#0b0d14] px-2 py-1 text-[11px] text-zinc-200 outline-none focus:border-sky-500/70"
        >
          <option value="">
            {lang === "en" ? "+ Pick key..." : "+ Pilih tombol..."}
          </option>
          {SPECIAL_KEY_GROUPS.map((group) => (
            <optgroup
              key={group.labelEn}
              label={lang === "en" ? group.labelEn : group.labelId}
            >
              {group.keys.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </optgroup>
          ))}
        </select>

        {/* Quick Preset Shortcuts */}
        <select
          value=""
          onChange={(e) => {
            const idx = Number(e.target.value);
            const preset = QUICK_SHORTCUT_PRESETS[idx];
            if (preset) {
              setRecording(false);
              onChange([...preset.keys]);
            }
          }}
          title={lang === "en" ? "Quick common shortcuts" : "Preset shortcut populer"}
          className="min-w-[116px] flex-1 rounded-md border border-white/10 bg-[#0b0d14] px-2 py-1 text-[11px] text-zinc-300 outline-none focus:border-sky-500/70"
        >
          <option value="">
            {lang === "en" ? "⚡ Presets..." : "⚡ Preset cepat..."}
          </option>
          {QUICK_SHORTCUT_PRESETS.map((p, idx) => (
            <option key={p.labelEn} value={idx}>
              {lang === "en" ? p.labelEn : p.labelId}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

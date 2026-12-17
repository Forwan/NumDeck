import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen, Info, Keyboard, Palette, Play, RefreshCw, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { ACTION_CATALOG, COLOR_PRESETS } from "../lib/actionCatalog";
import { t } from "../lib/i18n";
import {
  getKeyboardSettings,
  getSlotTriggerCap,
  isNumLockSlotFree,
  NUMPAD_KEY_MAP,
} from "../lib/numpadLayout";
import { tauriApi } from "../lib/tauriApi";
import { toLightSafeColor, useResolvedTheme } from "../lib/themeColors";
import {
  getActiveContainerBindings,
  getActiveProfile,
  useDeckStore,
} from "../store/useDeckStore";
import type { Action, AudioCommand, AudioTarget, KeyBinding } from "../types/deck";
import { HotkeyRecorder } from "./HotkeyRecorder";
import { IconPickerModal } from "./IconPickerModal";
import { KeyIconView } from "./KeyIconView";
import { MultiActionEditor } from "./MultiActionEditor";

export function KeyInspectorPanel() {
  const snapshot = useDeckStore((s) => s.snapshot);
  const selectedKey = useDeckStore((s) => s.selectedKey);
  const setBinding = useDeckStore((s) => s.setBinding);
  const assignNewFolderToKey = useDeckStore((s) => s.assignNewFolderToKey);
  const mutateConfig = useDeckStore((s) => s.mutateConfig);
  const pushToast = useDeckStore((s) => s.pushToast);

  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [obsScenes, setObsScenes] = useState<string[]>([]);
  const [loadingScenes, setLoadingScenes] = useState(false);
  const [extractingIcon, setExtractingIcon] = useState(false);
  const [customArgsMode, setCustomArgsMode] = useState(false);
  const [recordingTrigger, setRecordingTrigger] = useState(false);

  useEffect(() => {
    setCustomArgsMode(false);
    setRecordingTrigger(false);
  }, [selectedKey]);

  useEffect(() => {
    if (!recordingTrigger || !selectedKey) {
      tauriApi.setRecordingTrigger(false).catch(() => {});
      return;
    }

    let active = true;
    let unlisten: (() => void) | undefined;

    tauriApi.setRecordingTrigger(true).catch(() => {});

    const blockKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecordingTrigger(false);
      }
    };
    window.addEventListener("keydown", blockKey, true);

    tauriApi
      .onTriggerRecorded((ev) => {
        if (!active) return;
        setRecordingTrigger(false);
        mutateConfig((cfg) => {
          const kb = getKeyboardSettings(cfg.settings);
          const nextTriggers = { ...kb.custom_triggers };
          // Remove any duplicate slot that used the same physical key
          for (const [k, existing] of Object.entries(nextTriggers)) {
            if (
              existing &&
              existing.vk === ev.trigger.vk &&
              Boolean(existing.extended) === Boolean(ev.trigger.extended)
            ) {
              delete nextTriggers[k as keyof typeof nextTriggers];
            }
          }
          nextTriggers[selectedKey] = ev.trigger;
          cfg.settings.keyboard = { ...kb, custom_triggers: nextTriggers };
        });
        pushToast(
          "success",
          snapshot?.config.settings.language === "en"
            ? `Trigger key set to [${ev.trigger.label}]`
            : `Tombol pemicu diubah ke [${ev.trigger.label}]`
        );
      })
      .then((fn) => {
        if (!active) fn();
        else unlisten = fn;
      });

    return () => {
      active = false;
      window.removeEventListener("keydown", blockKey, true);
      unlisten?.();
      tauriApi.setRecordingTrigger(false).catch(() => {});
    };
  }, [recordingTrigger, selectedKey, mutateConfig, pushToast, snapshot?.config.settings.language]);

  const APP_ARG_PRESETS: { id: string; labelId: string; labelEn: string; args: string[] }[] = [
    { id: "default", labelId: "Normal (Default)", labelEn: "Normal (Default)", args: [] },
    {
      id: "new_window",
      labelId: "Buka Jendela Baru (Browser / App)",
      labelEn: "Open New Window (Browser / App)",
      args: ["--new-window"],
    },
    {
      id: "incognito",
      labelId: "Mode Privat / Incognito (Chrome / Edge)",
      labelEn: "Private / Incognito Mode (Chrome / Edge)",
      args: ["--incognito"],
    },
    {
      id: "fullscreen",
      labelId: "Layar Penuh (Fullscreen)",
      labelEn: "Start Fullscreen",
      args: ["--start-fullscreen"],
    },
    {
      id: "maximized",
      labelId: "Ukuran Penuh (Maximized)",
      labelEn: "Start Maximized",
      args: ["--start-maximized"],
    },
    {
      id: "minimized",
      labelId: "Buka Terkecil (Minimized)",
      labelEn: "Start Minimized",
      args: ["--start-minimized"],
    },
  ];

  const extractCleanAppName = (filePath: string): string => {
    const base = filePath.split(/[\\/]/).pop() ?? "";
    return base.replace(/\.(exe|lnk|bat|cmd)$/i, "").trim();
  };

  if (!snapshot) return null;

  const lang = snapshot.config.settings.language;
  const isLight = useResolvedTheme(snapshot.config.settings.theme) === "light";
  const profile = getActiveProfile(snapshot);
  const bindings = getActiveContainerBindings(snapshot);
  const inFolder = snapshot.folder_breadcrumbs.length > 0;
  const numLockFree = isNumLockSlotFree(snapshot.config.settings);

  if (!selectedKey) {
    return (
      <section className="flex h-60 shrink-0 items-center justify-center border-t border-white/[0.07] bg-[#10131c] px-6 text-xs text-zinc-500">
        {t(lang, "inspectorEmpty")}
      </section>
    );
  }

  const keySpec = NUMPAD_KEY_MAP[selectedKey];
  const isNumLockReserved = !numLockFree && selectedKey === "NumLock";
  const isAutoBack = inFolder && selectedKey === "Divide";
  const binding = bindings[selectedKey];
  const slotTrigger = getSlotTriggerCap(selectedKey, snapshot.config.settings);

  const resetSlotTrigger = () => {
    setRecordingTrigger(false);
    mutateConfig((cfg) => {
      const kb = getKeyboardSettings(cfg.settings);
      const nextTriggers = { ...kb.custom_triggers };
      delete nextTriggers[selectedKey];
      cfg.settings.keyboard = { ...kb, custom_triggers: nextTriggers };
    });
  };

  if (isNumLockReserved || isAutoBack) {
    return (
      <section className="flex h-60 shrink-0 flex-col items-center justify-center gap-2 border-t border-white/[0.07] bg-[#10131c] px-8 text-center">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-300">
          <Info size={20} />
        </div>
        <div className="text-sm font-semibold text-zinc-200">{keySpec.fullName}</div>
        <p className="max-w-md text-xs text-zinc-400">
          {isAutoBack ? t(lang, "autoBackNotice") : t(lang, "numlockReservedNotice")}
        </p>
      </section>
    );
  }

  if (!binding) {
    return (
      <section className="flex h-60 shrink-0 flex-col items-center justify-center gap-3 border-t border-white/[0.07] bg-[#10131c] px-6 text-center">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
          <span>
            {slotTrigger.isCustom
              ? `${lang === "en" ? "Key" : "Tombol"} ${slotTrigger.label}`
              : keySpec.fullName}{" "}
            — {lang === "en" ? "Empty Key" : "Tombol Kosong"}
          </span>
          <button
            type="button"
            onClick={() => setRecordingTrigger((r) => !r)}
            className={`flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold normal-case transition-all ${
              recordingTrigger
                ? "animate-pulse border-cyan-400 bg-cyan-500/20 text-cyan-200"
                : slotTrigger.isCustom
                ? "border-sky-500/45 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                : "border-white/10 bg-white/5 text-zinc-300 hover:border-white/25 hover:text-white"
            }`}
          >
            <Keyboard size={11} />
            <span>
              {recordingTrigger
                ? lang === "en"
                  ? "Press any key..."
                  : "Tekan tombol..."
                : `${lang === "en" ? "Trigger" : "Pemicu"}: ${slotTrigger.label}`}
            </span>
          </button>
          {slotTrigger.isCustom && (
            <button
              type="button"
              onClick={resetSlotTrigger}
              title={lang === "en" ? "Reset to Numpad key" : "Reset ke Numpad standar"}
              className="rounded-md border border-white/10 bg-white/5 p-1 text-zinc-400 hover:text-amber-300"
            >
              <RotateCcw size={10} />
            </button>
          )}
        </div>
        <p className="max-w-md text-xs text-zinc-500">
          {lang === "en"
            ? "Drag an action from the Action Library on the right, or pick a quick starter below:"
            : "Seret aksi dari Pustaka Aksi di sebelah kanan, atau pilih aksi cepat di bawah:"}
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          {ACTION_CATALOG.slice(0, 6).map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              onClick={() => setBinding(selectedKey, tpl.createBinding(lang))}
              className="rounded-lg border border-white/10 bg-[#171c2b] px-3 py-1.5 text-xs text-zinc-200 transition-colors hover:border-sky-400/50 hover:bg-[#1e2538]"
            >
              + {lang === "en" ? tpl.titleEn : tpl.titleId}
            </button>
          ))}
          <button
            type="button"
            onClick={() =>
              assignNewFolderToKey(selectedKey, lang === "en" ? "New Folder" : "Folder Baru")
            }
            className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200 hover:bg-amber-500/20"
          >
            + Folder
          </button>
        </div>
      </section>
    );
  }

  const patchBinding = (patch: Partial<KeyBinding>) => {
    setBinding(selectedKey, { ...binding, ...patch });
  };

  const patchAction = (action: Action) => {
    setBinding(selectedKey, { ...binding, action });
  };

  const browseFile = async (filters?: { name: string; extensions: string[] }[], directory = false) => {
    const picked = await open({ multiple: false, directory, filters });
    if (!picked || Array.isArray(picked)) return null;
    return picked;
  };

  const loadObsScenes = async () => {
    setLoadingScenes(true);
    try {
      const list = await tauriApi.getObsScenes(snapshot.config.settings.obs);
      setObsScenes(list);
      pushToast(
        "success",
        lang === "en"
          ? `Loaded ${list.length} OBS scenes`
          : `Berhasil memuat ${list.length} scene OBS`
      );
    } catch (err) {
      pushToast("error", String(err));
    } finally {
      setLoadingScenes(false);
    }
  };

  return (
    <section className="flex h-64 shrink-0 flex-col border-t border-white/[0.07] bg-[#10131c]">
      {/* Inspector Header */}
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-sky-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-sky-300">
            {slotTrigger.isCustom
              ? `${lang === "en" ? "Key" : "Tombol"} ${slotTrigger.label}`
              : keySpec.fullName}
          </span>
          <span className="text-xs font-medium text-zinc-400">
            {t(lang, "keyInspector")}
          </span>
          <div className="ml-1 flex items-center gap-1">
            <button
              type="button"
              onClick={() => setRecordingTrigger((r) => !r)}
              title={
                lang === "en"
                  ? "Map this slot to any physical key on another keyboard"
                  : "Ubah tombol fisik pemicu (bisa tombol apa saja di keyboard lain)"
              }
              className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-all ${
                recordingTrigger
                  ? "animate-pulse border-cyan-400 bg-cyan-500/20 text-cyan-200"
                  : slotTrigger.isCustom
                  ? "border-sky-500/45 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                  : "border-white/10 bg-white/5 text-zinc-300 hover:border-white/25 hover:text-white"
              }`}
            >
              <Keyboard size={11} />
              <span>
                {recordingTrigger
                  ? lang === "en"
                    ? "Press any key..."
                    : "Tekan tombol..."
                  : `${lang === "en" ? "Trigger" : "Pemicu"}: ${slotTrigger.label}`}
              </span>
            </button>
            {slotTrigger.isCustom && (
              <button
                type="button"
                onClick={resetSlotTrigger}
                title={
                  lang === "en"
                    ? "Reset trigger back to default Numpad key"
                    : "Kembalikan pemicu ke tombol Numpad standar"
                }
                className="rounded-md border border-white/10 bg-white/5 p-1 text-zinc-400 hover:text-amber-300"
              >
                <RotateCcw size={10} />
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {binding.action.type === "open_folder" && binding.action.folder_id && (
            <button
              type="button"
              onClick={() => tauriApi.enterFolder(binding.action.type === "open_folder" ? binding.action.folder_id : "")}
              className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-200 hover:bg-amber-500/25"
            >
              <FolderOpen size={13} />
              {t(lang, "openFolderEdit")}
            </button>
          )}

          <button
            type="button"
            onClick={async () => {
              try {
                await tauriApi.testAction(binding.action);
              } catch (err) {
                pushToast("error", String(err));
              }
            }}
            className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
          >
            <Play size={12} />
            {t(lang, "testAction")}
          </button>

          <button
            type="button"
            onClick={() => setBinding(selectedKey, null)}
            className="flex items-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
          >
            <Trash2 size={12} />
            {t(lang, "clearKey")}
          </button>
        </div>
      </div>

      {/* Inspector Body: Appearance (Left) + Action Config (Right) */}
      <div className="grid flex-1 grid-cols-12 gap-4 overflow-y-auto px-4 py-3">
        {/* Left: Visual Appearance */}
        <div className="col-span-5 flex gap-3 border-r border-white/[0.06] pr-4">
          {/* Interactive Preview Tile */}
          <div className="flex flex-col items-center gap-2">
            <button
              type="button"
              onClick={() => setIconPickerOpen(true)}
              style={{
                background: isLight
                  ? "linear-gradient(155deg, rgba(255, 255, 255, 0.94) 0%, rgba(241, 246, 255, 0.82) 100%)"
                  : `radial-gradient(120% 95% at 50% 10%, ${binding.accent_color}30 0%, ${binding.bg_color} 72%)`,
                borderColor: isLight ? "rgba(255, 255, 255, 0.95)" : `${binding.accent_color}66`,
              }}
              className={`deck-keycap ${
                isLight ? "nd-glass-tile" : "nd-oled-tile"
              } flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border p-2 text-center`}
              title={t(lang, "chooseIcon")}
            >
              <KeyIconView
                icon={binding.icon}
                color={isLight ? toLightSafeColor(binding.accent_color) : binding.accent_color}
                size={26}
              />
              {binding.show_label && (
                <span
                  className="max-w-full truncate text-[10px] font-semibold"
                  style={{ color: isLight ? "#0f172a" : binding.text_color }}
                >
                  {binding.label}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setIconPickerOpen(true)}
              className="flex items-center gap-1 rounded-md bg-white/5 px-2 py-1 text-[10px] font-medium text-zinc-300 hover:bg-white/10"
            >
              <Palette size={11} />
              {t(lang, "chooseIcon")}
            </button>
          </div>

          <div className="flex-1 space-y-2">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                {t(lang, "label")}
              </label>
              <input
                type="text"
                value={binding.label}
                onChange={(e) => patchBinding({ label: e.target.value })}
                className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500/70"
              />
            </div>

            <div className="flex items-center gap-3 text-[11px] text-zinc-300">
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={binding.show_label}
                  onChange={(e) => patchBinding({ show_label: e.target.checked })}
                  className="accent-sky-500"
                />
                {t(lang, "showLabel")}
              </label>
              <label className="flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={binding.repeat_on_hold}
                  onChange={(e) => patchBinding({ repeat_on_hold: e.target.checked })}
                  className="accent-sky-500"
                />
                {t(lang, "repeatHold")}
              </label>
            </div>

            {/* Color presets + custom pickers */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  title={preset.name}
                  onClick={() =>
                    patchBinding({ bg_color: preset.bg, accent_color: preset.accent })
                  }
                  style={{
                    background: `linear-gradient(135deg, ${preset.bg} 45%, ${preset.accent} 100%)`,
                  }}
                  className="h-5 w-5 rounded-full border border-white/20 transition-transform hover:scale-110"
                />
              ))}
              <label
                title={t(lang, "bgColor")}
                className="ml-1 flex cursor-pointer items-center gap-1 rounded border border-white/10 bg-[#0b0d14] px-1.5 py-0.5 text-[10px] text-zinc-400"
              >
                BG
                <input
                  type="color"
                  value={binding.bg_color}
                  onChange={(e) => patchBinding({ bg_color: e.target.value })}
                  className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                />
              </label>
              <label
                title={t(lang, "accentColor")}
                className="flex cursor-pointer items-center gap-1 rounded border border-white/10 bg-[#0b0d14] px-1.5 py-0.5 text-[10px] text-zinc-400"
              >
                Glow
                <input
                  type="color"
                  value={binding.accent_color}
                  onChange={(e) => patchBinding({ accent_color: e.target.value })}
                  className="h-3.5 w-3.5 cursor-pointer border-0 bg-transparent p-0"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Right: Action-Specific Configuration */}
        <div className="col-span-7 space-y-2.5 text-xs">
          {binding.action.type === "open_app" && (() => {
            const appAction = binding.action;
            const argsJoined = appAction.args.join(" ").trim();
            const matchedPreset = APP_ARG_PRESETS.find(
              (p) => p.args.join(" ") === argsJoined
            );
            const selectedPresetId =
              customArgsMode || (!matchedPreset && argsJoined.length > 0)
                ? "custom"
                : matchedPreset?.id ?? "default";

            const applyAppIconFromPath = async (targetPath: string, alsoUpdateLabel = false) => {
              if (!targetPath.trim()) return;
              setExtractingIcon(true);
              try {
                const fileName = await tauriApi.extractAppIcon(targetPath);
                const cleanName = extractCleanAppName(targetPath);
                const shouldUpdateLabel =
                  alsoUpdateLabel &&
                  cleanName.length > 0 &&
                  ["aplikasi", "app", ""].includes(binding.label.trim().toLowerCase());
                patchBinding({
                  icon: { kind: "image", file_name: fileName },
                  ...(shouldUpdateLabel ? { label: cleanName } : {}),
                  action: { ...appAction, path: targetPath },
                });
                pushToast(
                  "success",
                  lang === "en" ? "App icon applied!" : "Ikon aplikasi berhasil dipasang!"
                );
              } catch (err) {
                patchAction({ ...appAction, path: targetPath });
                pushToast("error", String(err));
              } finally {
                setExtractingIcon(false);
              }
            };

            return (
              <>
                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                    {lang === "en" ? "Application Path (.exe / .lnk)" : "Pilih Aplikasi (.exe / .lnk)"}
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={appAction.path}
                      onChange={(e) =>
                        patchAction({ ...appAction, path: e.target.value })
                      }
                      placeholder={
                        lang === "en"
                          ? "C:\\Program Files\\...\\app.exe or calc.exe"
                          : "C:\\Program Files\\...\\app.exe atau calc.exe"
                      }
                      className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-sky-500/70"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const p = await browseFile([
                          { name: "Programs", extensions: ["exe", "lnk", "bat", "cmd"] },
                        ]);
                        if (p) {
                          await applyAppIconFromPath(p, true);
                        }
                      }}
                      className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                    >
                      {t(lang, "browse")}
                    </button>
                    <button
                      type="button"
                      disabled={extractingIcon || !appAction.path.trim()}
                      onClick={() => applyAppIconFromPath(appAction.path, false)}
                      title={
                        lang === "en"
                          ? "Use this application's official icon"
                          : "Ambil ikon asli dari aplikasi ini"
                      }
                      className="flex shrink-0 items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
                    >
                      <Sparkles size={12} className={extractingIcon ? "animate-spin" : ""} />
                      <span>{lang === "en" ? "App Icon" : "Ikon App"}</span>
                    </button>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                    {lang === "en" ? "Launch Mode (Arguments)" : "Mode Buka Aplikasi (Argumen)"}
                  </label>
                  <select
                    value={selectedPresetId}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === "custom") {
                        setCustomArgsMode(true);
                        return;
                      }
                      setCustomArgsMode(false);
                      const preset = APP_ARG_PRESETS.find((p) => p.id === val);
                      if (preset) {
                        patchAction({ ...appAction, args: [...preset.args] });
                      }
                    }}
                    className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500/70"
                  >
                    {APP_ARG_PRESETS.map((p) => (
                      <option key={p.id} value={p.id} className="bg-[#141824]">
                        {lang === "en" ? p.labelEn : p.labelId}
                      </option>
                    ))}
                    <option value="custom" className="bg-[#141824]">
                      {lang === "en"
                        ? "Custom (type manually...)"
                        : "Kustom (isi manual untuk pengguna lanjut)..."}
                    </option>
                  </select>
                  {selectedPresetId === "custom" && (
                    <input
                      type="text"
                      value={appAction.args.join(" ")}
                      onChange={(e) => {
                        const args = e.target.value.trim() ? e.target.value.split(/\s+/) : [];
                        patchAction({ ...appAction, args });
                      }}
                      placeholder={lang === "en" ? "--custom-flag" : "--flag-kustom"}
                      className="mt-1.5 w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-sky-500/70"
                    />
                  )}
                </div>
              </>
            );
          })()}

          {binding.action.type === "open_url" && (
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                Website URL
              </label>
              <input
                type="text"
                value={binding.action.url}
                onChange={(e) => patchAction({ type: "open_url", url: e.target.value })}
                placeholder="https://youtube.com"
                className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-sky-500/70"
              />
            </div>
          )}

          {binding.action.type === "open_path" && (
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                {lang === "en" ? "Folder or File Path" : "Path Folder atau File"}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={binding.action.path}
                  onChange={(e) => patchAction({ type: "open_path", path: e.target.value })}
                  placeholder="D:\Projects"
                  className="flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 font-mono text-xs text-white outline-none focus:border-sky-500/70"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const p = await browseFile(undefined, true);
                    if (p) patchAction({ type: "open_path", path: p });
                  }}
                  className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                >
                  Folder
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const p = await browseFile(undefined, false);
                    if (p) patchAction({ type: "open_path", path: p });
                  }}
                  className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                >
                  File
                </button>
              </div>
            </div>
          )}

          {binding.action.type === "hotkey" && (
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                {lang === "en" ? "Key Combination" : "Kombinasi Shortcut Keyboard"}
              </label>
              <HotkeyRecorder
                keys={binding.action.keys}
                lang={lang}
                onChange={(keys) => patchAction({ type: "hotkey", keys })}
              />
            </div>
          )}

          {binding.action.type === "text_snippet" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-semibold uppercase text-zinc-400">
                  {lang === "en" ? "Text to Type / Paste" : "Teks yang Akan Diketik / Ditempel"}
                </label>
                <select
                  value={binding.action.mode}
                  onChange={(e) =>
                    patchAction({
                      ...binding.action,
                      mode: e.target.value as "clipboard_paste" | "unicode_typing",
                    } as Action)
                  }
                  className="rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1 text-[11px] text-zinc-200 outline-none"
                >
                  <option value="clipboard_paste">
                    {lang === "en" ? "Instant Paste (Clipboard)" : "Tempel Instan (Clipboard)"}
                  </option>
                  <option value="unicode_typing">
                    {lang === "en" ? "Direct Keystroke Typing" : "Ketik Karakter Langsung"}
                  </option>
                </select>
              </div>
              <textarea
                rows={3}
                value={binding.action.text}
                onChange={(e) =>
                  patchAction({ ...binding.action, text: e.target.value } as Action)
                }
                placeholder={lang === "en" ? "Enter reusable text snippet..." : "Masukkan teks cepat..."}
                className="w-full resize-none rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500/70"
              />
            </div>
          )}

          {binding.action.type === "media_control" && (
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                {lang === "en" ? "Media Command" : "Perintah Media"}
              </label>
              <select
                value={binding.action.command}
                onChange={(e) =>
                  patchAction({
                    type: "media_control",
                    command: e.target.value as "play_pause" | "next" | "previous" | "stop",
                  })
                }
                className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
              >
                <option value="play_pause">Play / Pause</option>
                <option value="next">Next Track</option>
                <option value="previous">Previous Track</option>
                <option value="stop">Stop</option>
              </select>
            </div>
          )}

          {binding.action.type === "audio_control" && (() => {
            const audioAct = binding.action;
            const currentTarget: AudioTarget = audioAct.target ?? { kind: "mixer_active" };
            const showTargetPicker =
              audioAct.command !== "toggle_mic_mute" &&
              audioAct.command !== "cycle_mixer_target";

            const setAudioTargetKind = (kind: AudioTarget["kind"]) => {
              let nextTarget: AudioTarget;
              if (kind === "master") nextTarget = { kind: "master" };
              else if (kind === "foreground_app") nextTarget = { kind: "foreground_app" };
              else if (kind === "specific_app") {
                const first = snapshot.audio_sessions[0];
                nextTarget = {
                  kind: "specific_app",
                  app_id: first?.app_id ?? "",
                  display_name: first?.display_name ?? "",
                };
              } else {
                nextTarget = { kind: "mixer_active" };
              }
              patchAction({ ...audioAct, target: nextTarget });
            };

            const pickAudioAppSession = async (
              appId: string,
              displayName: string,
              exePath: string
            ) => {
              const nextAction: Action = {
                ...audioAct,
                target: { kind: "specific_app", app_id: appId, display_name: displayName },
              };
              const cmdSuffix =
                audioAct.command === "volume_up"
                  ? " +"
                  : audioAct.command === "volume_down"
                  ? " -"
                  : audioAct.command === "toggle_speaker_mute"
                  ? " Mute"
                  : "";
              const genericLabels = [
                "app vol",
                "vol +",
                "vol -",
                "mute spk",
                "mixer",
                "audio",
                "",
              ];
              const shouldUpdateLabel = genericLabels.includes(
                binding.label.trim().toLowerCase()
              );

              if (exePath.trim()) {
                setExtractingIcon(true);
                try {
                  const fileName = await tauriApi.extractAppIcon(exePath);
                  patchBinding({
                    icon: { kind: "image", file_name: fileName },
                    ...(shouldUpdateLabel ? { label: `${displayName}${cmdSuffix}` } : {}),
                    action: nextAction,
                  });
                  pushToast(
                    "success",
                    lang === "en"
                      ? `Target set to ${displayName} with its app icon`
                      : `Target diarahkan ke ${displayName} lengkap dengan ikon aplikasinya`
                  );
                  return;
                } catch {
                  // Fallback without icon file if extraction fails
                } finally {
                  setExtractingIcon(false);
                }
              }
              patchBinding({
                ...(shouldUpdateLabel ? { label: `${displayName}${cmdSuffix}` } : {}),
                action: nextAction,
              });
            };

            return (
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                      {lang === "en" ? "Audio Action" : "Aksi Audio Windows"}
                    </label>
                    <select
                      value={audioAct.command}
                      onChange={(e) =>
                        patchAction({
                          ...audioAct,
                          command: e.target.value as AudioCommand,
                        })
                      }
                      className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
                    >
                      <option value="volume_up">
                        {lang === "en" ? "Volume Up (+)" : "Volume Naik (+)"}
                      </option>
                      <option value="volume_down">
                        {lang === "en" ? "Volume Down (-)" : "Volume Turun (-)"}
                      </option>
                      <option value="toggle_speaker_mute">
                        {lang === "en"
                          ? "Toggle Output Mute (Live)"
                          : "Toggle Mute Output (Master / App)"}
                      </option>
                      <option value="set_volume">
                        {lang === "en" ? "Set Exact Volume (%)" : "Atur Volume Persen (%)"}
                      </option>
                      <option value="cycle_mixer_target">
                        {lang === "en"
                          ? "Cycle Audio Mixer Target (Master / Apps)"
                          : "Ganti Target Audio Mixer (Master / Aplikasi)"}
                      </option>
                      <option value="select_mixer_target">
                        {lang === "en"
                          ? "Select Audio Mixer Target"
                          : "Pilih Target Audio Mixer Tertentu"}
                      </option>
                      <option value="toggle_mic_mute">
                        {lang === "en"
                          ? "Toggle Microphone Mute (Live)"
                          : "Toggle Mute Mikrofon (Live)"}
                      </option>
                    </select>
                  </div>

                  {showTargetPicker && (
                    <div>
                      <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                        {lang === "en" ? "Audio Target" : "Target Suara"}
                      </label>
                      <select
                        value={currentTarget.kind}
                        onChange={(e) =>
                          setAudioTargetKind(e.target.value as AudioTarget["kind"])
                        }
                        className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
                      >
                        {audioAct.command !== "select_mixer_target" && (
                          <option value="mixer_active">
                            {lang === "en"
                              ? "Follow Audio Bar Mixer (Default)"
                              : "Ikuti Audio Mixer di Bar Atas (Default)"}
                          </option>
                        )}
                        <option value="master">
                          {lang === "en"
                            ? "Master Speaker (Always All Audio)"
                            : "Speaker Utama (Selalu Master)"}
                        </option>
                        <option value="foreground_app">
                          {lang === "en"
                            ? "Active / Focused App (Auto)"
                            : "Aplikasi Sedang Aktif (Otomatis)"}
                        </option>
                        <option value="specific_app">
                          {lang === "en"
                            ? "Specific Application..."
                            : "Aplikasi Tertentu..."}
                        </option>
                      </select>
                    </div>
                  )}
                </div>

                {/* Step / Exact % parameter */}
                {(audioAct.command === "volume_up" || audioAct.command === "volume_down") && (
                  <div className="flex items-center gap-3">
                    <label className="text-[10px] font-semibold uppercase text-zinc-400">
                      Step (%)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={25}
                      value={audioAct.step ?? 4}
                      onChange={(e) =>
                        patchAction({
                          ...audioAct,
                          step: Math.max(1, Math.min(25, Number(e.target.value) || 4)),
                        })
                      }
                      className="w-20 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1 font-mono text-xs text-white outline-none"
                    />
                    <span className="text-[10px] text-zinc-500">
                      {lang === "en"
                        ? "Hold key to adjust smoothly"
                        : "Tahan tombol untuk naik/turun kontinu"}
                    </span>
                  </div>
                )}

                {audioAct.command === "set_volume" && (
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                      Target Volume ({audioAct.value ?? 50}%)
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={audioAct.value ?? 50}
                      onChange={(e) =>
                        patchAction({
                          ...audioAct,
                          value: Number(e.target.value),
                        })
                      }
                      className="w-full accent-sky-500"
                    />
                  </div>
                )}

                {audioAct.command === "cycle_mixer_target" && (
                  <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                    {lang === "en"
                      ? "Pressing this button on Numpad or Overlay cycles the top Audio Bar & volume buttons between Master and every active audio app — showing that app's real icon automatically."
                      : "Menekan tombol ini (di Numpad maupun Overlay) akan mengganti target Bar Audio & tombol Volume antar Master dan tiap aplikasi yang sedang bersuara, lengkap dengan ikon aplikasinya."}
                  </p>
                )}

                {/* Specific App Picker with Real Icons */}
                {showTargetPicker && currentTarget.kind === "specific_app" && (
                  <div className="space-y-1.5 rounded-xl border border-white/10 bg-[#0b0d14]/70 p-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-semibold uppercase text-zinc-400">
                        {lang === "en"
                          ? "Pick Active Audio App (auto applies real icon)"
                          : "Pilih Aplikasi Bersuara (otomatis pasang ikon asli)"}
                      </span>
                      <button
                        type="button"
                        onClick={() => tauriApi.listAudioSessions().catch(() => {})}
                        className="flex items-center gap-1 rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-zinc-300 hover:bg-white/10"
                      >
                        <RefreshCw size={10} />
                        {lang === "en" ? "Refresh" : "Segarkan"}
                      </button>
                    </div>

                    {snapshot.audio_sessions.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {snapshot.audio_sessions.map((s) => {
                          const isSelectedApp =
                            currentTarget.app_id.toLowerCase() === s.app_id.toLowerCase();
                          return (
                            <button
                              key={s.app_id}
                              type="button"
                              disabled={extractingIcon}
                              onClick={() =>
                                pickAudioAppSession(s.app_id, s.display_name, s.exe_path)
                              }
                              className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                                isSelectedApp
                                  ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                                  : "border-white/10 bg-white/5 text-zinc-200 hover:border-sky-400/40 hover:bg-white/10"
                              }`}
                            >
                              {s.icon_data_url && (
                                <img
                                  src={s.icon_data_url}
                                  alt={s.display_name}
                                  className="h-4 w-4 rounded-sm object-contain"
                                />
                              )}
                              <span>{s.display_name}</span>
                              <span className="font-mono text-[9px] text-zinc-400">
                                {s.muted ? "MUTE" : `${s.volume}%`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="text-[10px] text-zinc-500">
                        {lang === "en"
                          ? "No audio app active right now — type process name below (e.g. spotify.exe):"
                          : "Belum ada aplikasi bersuara saat ini — ketik nama proses di bawah (misal spotify.exe):"}
                      </div>
                    )}

                    <input
                      type="text"
                      value={currentTarget.app_id}
                      onChange={(e) =>
                        patchAction({
                          ...audioAct,
                          target: {
                            kind: "specific_app",
                            app_id: e.target.value,
                            display_name: currentTarget.display_name ?? "",
                          },
                        })
                      }
                      placeholder="spotify.exe / discord.exe / chrome.exe"
                      className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1 font-mono text-[11px] text-white outline-none focus:border-sky-500/70"
                    />
                  </div>
                )}
              </div>
            );
          })()}

          {binding.action.type === "play_sound" && (
            <div className="space-y-2">
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                  {lang === "en" ? "Audio Clip (.mp3 / .wav / .ogg)" : "File Audio (.mp3 / .wav / .ogg)"}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={binding.action.file_path}
                    onChange={(e) =>
                      patchAction({ ...binding.action, file_path: e.target.value } as Action)
                    }
                    placeholder="C:\Sounds\airhorn.mp3"
                    className="flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 font-mono text-xs text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const p = await browseFile([
                        { name: "Audio", extensions: ["mp3", "wav", "ogg", "flac"] },
                      ]);
                      if (p) patchAction({ ...binding.action, file_path: p } as Action);
                    }}
                    className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    {t(lang, "browse")}
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-4">
                <label className="flex flex-1 items-center gap-2 text-[11px] text-zinc-300">
                  <span>Vol {Math.round(binding.action.volume * 100)}%</span>
                  <input
                    type="range"
                    min={0}
                    max={1.5}
                    step={0.05}
                    value={binding.action.volume}
                    onChange={(e) =>
                      patchAction({
                        ...binding.action,
                        volume: Number(e.target.value),
                      } as Action)
                    }
                    className="flex-1 accent-pink-500"
                  />
                </label>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={binding.action.stop_previous}
                    onChange={(e) =>
                      patchAction({
                        ...binding.action,
                        stop_previous: e.target.checked,
                      } as Action)
                    }
                    className="accent-pink-500"
                  />
                  {lang === "en" ? "Stop previous clips" : "Hentikan SFX lain"}
                </label>
              </div>
            </div>
          )}

          {binding.action.type === "shell_command" && (
            <div className="space-y-2">
              <div className="flex items-center gap-3">
                <select
                  value={binding.action.shell}
                  onChange={(e) =>
                    patchAction({
                      ...binding.action,
                      shell: e.target.value as "power_shell" | "cmd",
                    } as Action)
                  }
                  className="rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1 text-xs text-white outline-none"
                >
                  <option value="power_shell">PowerShell</option>
                  <option value="cmd">Command Prompt (CMD)</option>
                </select>
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={binding.action.hidden}
                    onChange={(e) =>
                      patchAction({ ...binding.action, hidden: e.target.checked } as Action)
                    }
                    className="accent-teal-500"
                  />
                  {lang === "en" ? "Run silently in background" : "Jalankan tersembunyi (silent)"}
                </label>
              </div>
              <textarea
                rows={2}
                value={binding.action.command}
                onChange={(e) =>
                  patchAction({ ...binding.action, command: e.target.value } as Action)
                }
                placeholder='Get-Date | Set-Clipboard'
                className="w-full resize-none rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 font-mono text-xs text-teal-200 outline-none focus:border-teal-500/70"
              />
            </div>
          )}

          {binding.action.type === "http_webhook" && (
            <div className="space-y-2">
              <div className="flex gap-2">
                <select
                  value={binding.action.method}
                  onChange={(e) =>
                    patchAction({ ...binding.action, method: e.target.value } as Action)
                  }
                  className="w-24 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 font-mono text-xs text-cyan-300 outline-none"
                >
                  <option value="POST">POST</option>
                  <option value="GET">GET</option>
                  <option value="PUT">PUT</option>
                  <option value="DELETE">DELETE</option>
                </select>
                <input
                  type="text"
                  value={binding.action.url}
                  onChange={(e) =>
                    patchAction({ ...binding.action, url: e.target.value } as Action)
                  }
                  placeholder="https://discord.com/api/webhooks/..."
                  className="flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 font-mono text-xs text-white outline-none"
                />
              </div>
              <textarea
                rows={2}
                value={binding.action.body ?? ""}
                onChange={(e) =>
                  patchAction({
                    ...binding.action,
                    body: e.target.value ? e.target.value : null,
                  } as Action)
                }
                placeholder='{"content": "Hello from NumDeck!"}'
                className="w-full resize-none rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 font-mono text-xs text-zinc-200 outline-none"
              />
            </div>
          )}

          {binding.action.type === "obs_action" && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <select
                  value={binding.action.command.op}
                  onChange={(e) => {
                    const op = e.target.value;
                    if (op === "toggle_record")
                      patchAction({ type: "obs_action", command: { op: "toggle_record" } });
                    else if (op === "toggle_stream")
                      patchAction({ type: "obs_action", command: { op: "toggle_stream" } });
                    else if (op === "switch_scene")
                      patchAction({
                        type: "obs_action",
                        command: { op: "switch_scene", scene_name: obsScenes[0] ?? "Scene" },
                      });
                    else if (op === "toggle_input_mute")
                      patchAction({
                        type: "obs_action",
                        command: { op: "toggle_input_mute", input_name: "Mic/Aux" },
                      });
                    else
                      patchAction({
                        type: "obs_action",
                        command: {
                          op: "toggle_scene_item",
                          scene_name: obsScenes[0] ?? "Scene",
                          item_name: "Webcam",
                        },
                      });
                  }}
                  className="flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
                >
                  <option value="switch_scene">
                    {lang === "en" ? "Switch Scene" : "Ganti Scene (Switch Scene)"}
                  </option>
                  <option value="toggle_record">Toggle Recording</option>
                  <option value="toggle_stream">Toggle Streaming</option>
                  <option value="toggle_input_mute">Toggle Mute Audio Input</option>
                  <option value="toggle_scene_item">Toggle Visibility Source</option>
                </select>
                <button
                  type="button"
                  onClick={loadObsScenes}
                  disabled={loadingScenes}
                  className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] text-zinc-200 hover:bg-white/10"
                >
                  <RefreshCw size={12} className={loadingScenes ? "animate-spin" : ""} />
                  Scenes
                </button>
              </div>

              {binding.action.command.op === "switch_scene" && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={binding.action.command.scene_name}
                    onChange={(e) =>
                      patchAction({
                        type: "obs_action",
                        command: { op: "switch_scene", scene_name: e.target.value },
                      })
                    }
                    placeholder={lang === "en" ? "OBS Scene Name" : "Nama Scene OBS"}
                    className="flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
                  />
                  {obsScenes.length > 0 && (
                    <select
                      value={binding.action.command.scene_name}
                      onChange={(e) =>
                        patchAction({
                          type: "obs_action",
                          command: { op: "switch_scene", scene_name: e.target.value },
                        })
                      }
                      className="rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 text-xs text-white outline-none"
                    >
                      {obsScenes.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {binding.action.command.op === "toggle_input_mute" && (
                <input
                  type="text"
                  value={binding.action.command.input_name}
                  onChange={(e) =>
                    patchAction({
                      type: "obs_action",
                      command: { op: "toggle_input_mute", input_name: e.target.value },
                    })
                  }
                  placeholder={
                    lang === "en"
                      ? "OBS Audio Input Name (e.g. Mic/Aux)"
                      : "Nama Input Audio OBS (misal: Mic/Aux)"
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
                />
              )}

              {binding.action.command.op === "toggle_scene_item" && (() => {
                const sceneItemCmd = binding.action.command;
                return (
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={sceneItemCmd.scene_name}
                      onChange={(e) =>
                        patchAction({
                          type: "obs_action",
                          command: {
                            op: "toggle_scene_item",
                            scene_name: e.target.value,
                            item_name: sceneItemCmd.item_name,
                          },
                        })
                      }
                      placeholder={lang === "en" ? "Scene Name" : "Nama Scene"}
                      className="rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                    <input
                      type="text"
                      value={sceneItemCmd.item_name}
                      onChange={(e) =>
                        patchAction({
                          type: "obs_action",
                          command: {
                            op: "toggle_scene_item",
                            scene_name: sceneItemCmd.scene_name,
                            item_name: e.target.value,
                          },
                        })
                      }
                      placeholder={lang === "en" ? "Source / Item Name" : "Nama Source / Item"}
                      className="rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
                    />
                  </div>
                );
              })()}
            </div>
          )}

          {binding.action.type === "system_power" && (
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                {lang === "en" ? "System Utility" : "Utilitas Windows"}
              </label>
              <select
                value={binding.action.command}
                onChange={(e) =>
                  patchAction({
                    type: "system_power",
                    command: e.target.value as "lock" | "sleep" | "screenshot" | "show_desktop",
                  })
                }
                className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
              >
                <option value="screenshot">Screenshot Snipping Tool (Win+Shift+S)</option>
                <option value="show_desktop">Show Desktop (Win+D)</option>
                <option value="lock">
                  {lang === "en" ? "Lock PC (Lock Workstation)" : "Kunci PC (Lock Workstation)"}
                </option>
                <option value="sleep">Sleep PC</option>
              </select>
            </div>
          )}

          {binding.action.type === "open_folder" && profile && (
            <div className="space-y-2">
              <label className="block text-[10px] font-semibold uppercase text-zinc-400">
                {lang === "en" ? "Folder Name" : "Nama Folder"}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={profile.folders[binding.action.folder_id]?.name ?? binding.label}
                  onChange={(e) => {
                    const folderId = binding.action.type === "open_folder" ? binding.action.folder_id : "";
                    const nextName = e.target.value;
                    mutateConfig((cfg) => {
                      const p = cfg.profiles.find((x) => x.id === profile.id);
                      if (!p) return;
                      if (p.folders[folderId]) {
                        p.folders[folderId].name = nextName;
                      }
                      const pageMap =
                        snapshot.folder_breadcrumbs.length > 0
                          ? p.folders[snapshot.folder_breadcrumbs[snapshot.folder_breadcrumbs.length - 1].id]?.bindings
                          : p.pages[snapshot.active_page_index]?.bindings;
                      if (pageMap?.[selectedKey]) {
                        pageMap[selectedKey]!.label = nextName;
                      }
                    });
                  }}
                  className="flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() =>
                    tauriApi.enterFolder(
                      binding.action.type === "open_folder" ? binding.action.folder_id : ""
                    )
                  }
                  className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
                >
                  {lang === "en" ? "Open & Edit Keys →" : "Buka & Isi Tombol →"}
                </button>
              </div>
            </div>
          )}

          {binding.action.type === "switch_profile" && (
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                {lang === "en" ? "Target Profile" : "Profil Tujuan"}
              </label>
              <select
                value={binding.action.profile_id}
                onChange={(e) =>
                  patchAction({ type: "switch_profile", profile_id: e.target.value })
                }
                className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
              >
                <option value="">
                  {lang === "en" ? "-- Select Profile --" : "-- Pilih Profil --"}
                </option>
                {snapshot.config.profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {binding.action.type === "switch_page" && (
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                {lang === "en" ? "Page Navigation" : "Navigasi Halaman"}
              </label>
              <select
                value={
                  binding.action.target.mode === "index"
                    ? `index:${binding.action.target.index}`
                    : binding.action.target.mode
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === "next") patchAction({ type: "switch_page", target: { mode: "next" } });
                  else if (val === "previous")
                    patchAction({ type: "switch_page", target: { mode: "previous" } });
                  else
                    patchAction({
                      type: "switch_page",
                      target: { mode: "index", index: Number(val.split(":")[1]) || 0 },
                    });
                }}
                className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
              >
                <option value="next">{lang === "en" ? "Next Page" : "Halaman Berikutnya"}</option>
                <option value="previous">{lang === "en" ? "Previous Page" : "Halaman Sebelumnya"}</option>
                {profile?.pages.map((pg, idx) => (
                  <option key={pg.id} value={`index:${idx}`}>
                    {pg.name} (#{idx + 1})
                  </option>
                ))}
              </select>
            </div>
          )}

          {binding.action.type === "multi_action" && (
            <MultiActionEditor
              steps={binding.action.steps}
              lang={lang}
              onChange={(steps) => patchAction({ type: "multi_action", steps })}
            />
          )}

          {(binding.action.type === "toggle_hud" || binding.action.type === "stop_all_sounds") && (
            <p className="rounded-lg border border-white/5 bg-[#0b0d14] p-3 text-xs text-zinc-400">
              {binding.action.type === "toggle_hud"
                ? lang === "en"
                  ? "Pressing this key toggles the Mini Overlay HUD between visible (Pinned) and hidden (Off)."
                  : "Menekan tombol ini akan langsung menampilkan (Pinned) atau menyembunyikan (Hidden) Mini Overlay HUD."
                : lang === "en"
                ? "Immediately stops all currently playing Soundboard audio clips."
                : "Menghentikan seketika seluruh efek suara Soundboard yang sedang berbunyi."}
            </p>
          )}
        </div>
      </div>

      {iconPickerOpen && (
        <IconPickerModal
          current={binding.icon}
          accentColor={binding.accent_color}
          lang={lang}
          onSelect={(icon) => patchBinding({ icon })}
          onClose={() => setIconPickerOpen(false)}
        />
      )}
    </section>
  );
}

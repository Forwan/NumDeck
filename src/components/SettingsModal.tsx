import { open, save } from "@tauri-apps/plugin-dialog";
import {
  AlertTriangle,
  Check,
  Crosshair,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  FileUp,
  Globe,
  Headphones,
  Heart,
  Info,
  Keyboard,
  Minimize2,
  Monitor,
  Moon,
  Music,
  Power,
  RefreshCw,
  RotateCcw,
  Settings,
  Smartphone,
  Sparkles,
  Square,
  Sun,
  Upload,
  Usb,
  Volume2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  detectActiveTriggerPresetId,
  getKeyboardSettings,
  TRIGGER_LAYOUT_PRESETS,
} from "../lib/numpadLayout";
import { tauriApi } from "../lib/tauriApi";
import { useDeckStore } from "../store/useDeckStore";
import type {
  AppSettings,
  AudioOutputDeviceInfo,
  ConnectedKeyboard,
  HudMode,
  KeyboardSettings,
  MobileSettings,
  SoundboardSettings,
  ThemeMode,
  ToggleMode,
} from "../types/deck";
import { HotkeyRecorder } from "./HotkeyRecorder";
import { MobileRemoteTab } from "./MobileRemoteTab";
import { ObsIcon } from "./ObsIcon";
import { TemplateGalleryView } from "./TemplateGalleryView";

export type SettingsTabId =
  | "keyboard"
  | "hud"
  | "obs"
  | "soundboard"
  | "mobile"
  | "templates"
  | "general";

interface SettingsModalProps {
  initialTab?: SettingsTabId;
  onClose: () => void;
}

export function SettingsModal({ initialTab = "keyboard", onClose }: SettingsModalProps) {
  const snapshot = useDeckStore((s) => s.snapshot);
  const mutateConfig = useDeckStore((s) => s.mutateConfig);
  const applySnapshot = useDeckStore((s) => s.applySnapshot);
  const pushToast = useDeckStore((s) => s.pushToast);

  const [tab, setTab] = useState<SettingsTabId>(initialTab);
  const [obsStatus, setObsStatus] = useState<string | null>(null);
  const [testingObs, setTestingObs] = useState(false);
  const [audioDevices, setAudioDevices] = useState<AudioOutputDeviceInfo[]>([]);
  const [loadingAudioDevices, setLoadingAudioDevices] = useState(false);
  const [testingSoundboard, setTestingSoundboard] = useState(false);
  const [exportProfileId, setExportProfileId] = useState<string>(
    snapshot?.active_profile_id ?? snapshot?.config.default_profile_id ?? ""
  );
  const [confirmReset, setConfirmReset] = useState<"settings" | "all" | null>(null);
  const [keyboards, setKeyboards] = useState<ConnectedKeyboard[]>([]);
  const [loadingKeyboards, setLoadingKeyboards] = useState(false);
  const [detectingKeyboard, setDetectingKeyboard] = useState(false);

  const refreshKeyboards = useCallback(async () => {
    setLoadingKeyboards(true);
    try {
      const list = await tauriApi.listConnectedKeyboards();
      setKeyboards(list);
    } catch {
      // ignore
    } finally {
      setLoadingKeyboards(false);
    }
  }, []);

  const refreshAudioDevices = useCallback(async () => {
    setLoadingAudioDevices(true);
    try {
      const list = await tauriApi.listSoundboardDevices();
      setAudioDevices(list);
    } catch {
      setAudioDevices([]);
    } finally {
      setLoadingAudioDevices(false);
    }
  }, []);

  useEffect(() => {
    refreshKeyboards();
    refreshAudioDevices();
    let active = true;
    let unlisten: (() => void) | undefined;
    tauriApi
      .onKeyboardsChanged(() => {
        if (active) refreshKeyboards();
      })
      .then((fn) => {
        if (!active) fn();
        else unlisten = fn;
      });
    return () => {
      active = false;
      unlisten?.();
    };
  }, [refreshKeyboards, refreshAudioDevices]);

  useEffect(() => {
    if (!detectingKeyboard) {
      tauriApi.setDetectingKeyboard(false).catch(() => {});
      return;
    }

    let active = true;
    let unlisten: (() => void) | undefined;
    tauriApi.setDetectingKeyboard(true).catch(() => {});

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setDetectingKeyboard(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);

    tauriApi
      .onKeyboardDetected((ev) => {
        if (!active) return;
        setDetectingKeyboard(false);
        mutateConfig((cfg) => {
          const kb = getKeyboardSettings(cfg.settings);
          cfg.settings.keyboard = {
            ...kb,
            mode: "specific_device",
            target_device_id: ev.device_id,
            target_vid_pid: ev.vid_pid,
            target_device_name: ev.name,
          };
        });
        refreshKeyboards();
        pushToast(
          "success",
          snapshot?.config.settings.language === "en"
            ? `Locked onto keyboard: ${ev.name} (key: ${ev.key_label})`
            : `Keyboard terpilih: ${ev.name} (tombol: ${ev.key_label})`
        );
      })
      .then((fn) => {
        if (!active) fn();
        else unlisten = fn;
      });

    return () => {
      active = false;
      window.removeEventListener("keydown", onKeyDown, true);
      unlisten?.();
      tauriApi.setDetectingKeyboard(false).catch(() => {});
    };
  }, [detectingKeyboard, mutateConfig, pushToast, refreshKeyboards, snapshot?.config.settings.language]);

  if (!snapshot) return null;

  const settings = snapshot.config.settings;
  const lang = settings.language;
  const kbSettings = getKeyboardSettings(settings);
  const activeTriggerPresetId = detectActiveTriggerPresetId(kbSettings.custom_triggers);
  const customTriggerCount = Object.keys(kbSettings.custom_triggers).length;

  const updateSettings = (patch: Partial<AppSettings>) => {
    mutateConfig((cfg) => {
      cfg.settings = { ...cfg.settings, ...patch };
    });
  };

  const updateKeyboard = (patch: Partial<KeyboardSettings>) => {
    mutateConfig((cfg) => {
      cfg.settings.keyboard = { ...getKeyboardSettings(cfg.settings), ...patch };
    });
  };

  const updateHud = (patch: Partial<AppSettings["hud"]>) => {
    mutateConfig((cfg) => {
      cfg.settings.hud = { ...cfg.settings.hud, ...patch };
    });
  };

  const updateObs = (patch: Partial<AppSettings["obs"]>) => {
    mutateConfig((cfg) => {
      cfg.settings.obs = { ...cfg.settings.obs, ...patch };
    });
  };

  const defaultSoundboard: SoundboardSettings = {
    output_device: null,
    monitor_enabled: true,
    monitor_device: null,
    monitor_volume: 0.85,
  };
  const sbSettings: SoundboardSettings = {
    ...defaultSoundboard,
    ...(settings.soundboard ?? {}),
  };

  const updateSoundboard = (patch: Partial<SoundboardSettings>) => {
    mutateConfig((cfg) => {
      cfg.settings.soundboard = {
        ...defaultSoundboard,
        ...(cfg.settings.soundboard ?? {}),
        ...patch,
      };
    });
  };

  const defaultMobile: MobileSettings = {
    enabled: false,
    port: 8765,
    token: "",
    preferred_ip: null,
  };
  const mobileSettings: MobileSettings = {
    ...defaultMobile,
    ...(settings.mobile ?? {}),
  };

  const updateMobile = (patch: Partial<MobileSettings>) => {
    mutateConfig((cfg) => {
      cfg.settings.mobile = {
        ...defaultMobile,
        ...(cfg.settings.mobile ?? {}),
        ...patch,
      };
    });
  };

  const handleTestSoundboard = async () => {
    setTestingSoundboard(true);
    try {
      const routed = await tauriApi.testSoundboardRouting();
      pushToast(
        "success",
        lang === "en"
          ? `Test chime sent to: ${routed}`
          : `Suara tes dikirim ke: ${routed}`
      );
    } catch (err) {
      pushToast("error", String(err));
    } finally {
      setTestingSoundboard(false);
    }
  };

  const handleTestObs = async () => {
    setTestingObs(true);
    setObsStatus(null);
    try {
      const info = await tauriApi.testObsConnection(settings.obs);
      setObsStatus(`✓ ${info}`);
      pushToast("success", info);
    } catch (err) {
      setObsStatus(`✕ ${String(err)}`);
    } finally {
      setTestingObs(false);
    }
  };

  const handleExport = async () => {
    const dest = await save({
      defaultPath: "numdeck-backup.json",
      filters: [{ name: "NumDeck Config", extensions: ["json"] }],
    });
    if (!dest) return;
    try {
      await tauriApi.exportConfigFile(dest);
      pushToast("success", lang === "en" ? "Backup exported!" : "Backup berhasil diekspor!");
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleImport = async () => {
    const src = await open({
      multiple: false,
      filters: [{ name: "NumDeck Config", extensions: ["json"] }],
    });
    if (!src || Array.isArray(src)) return;
    try {
      const next = await tauriApi.importConfigFile(src);
      applySnapshot(next);
      pushToast("success", lang === "en" ? "Backup imported!" : "Backup berhasil dimuat!");
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleExportTemplate = async () => {
    const targetId = exportProfileId || snapshot.active_profile_id;
    const prof = snapshot.config.profiles.find((p) => p.id === targetId);
    const slug = (prof?.name ?? "template")
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-|-$/g, "");
    const dest = await save({
      defaultPath: `${slug || "numdeck"}.numdeck-template.json`,
      filters: [{ name: "NumDeck Template", extensions: ["json"] }],
    });
    if (!dest) return;
    try {
      await tauriApi.exportProfileTemplate(targetId, dest);
      pushToast(
        "success",
        lang === "en"
          ? `Template "${prof?.name ?? ""}" exported!`
          : `Template "${prof?.name ?? ""}" berhasil diekspor!`
      );
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleImportTemplate = async () => {
    const src = await open({
      multiple: false,
      filters: [{ name: "NumDeck Template / Config", extensions: ["json"] }],
    });
    if (!src || Array.isArray(src)) return;
    try {
      const next = await tauriApi.importProfileTemplate(src);
      applySnapshot(next);
      pushToast(
        "success",
        lang === "en"
          ? "Template imported as a new profile!"
          : "Template berhasil diimpor sebagai profil baru!"
      );
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleConfirmReset = async () => {
    if (!confirmReset) return;
    try {
      const next =
        confirmReset === "settings"
          ? await tauriApi.resetSettingsOnly()
          : await tauriApi.resetAllConfig();
      applySnapshot(next);
      pushToast(
        "success",
        confirmReset === "settings"
          ? lang === "en"
            ? "Settings restored to defaults"
            : "Pengaturan dikembalikan ke default"
          : lang === "en"
          ? "All NumDeck data reset to factory defaults"
          : "Seluruh konfigurasi dikembalikan ke default pabrik"
      );
    } catch (err) {
      pushToast("error", String(err));
    } finally {
      setConfirmReset(null);
    }
  };

  const tabs = [
    { id: "keyboard" as const, icon: Keyboard, label: lang === "en" ? "Keyboard Picker" : "Pilih Keyboard" },
    { id: "hud" as const, icon: Monitor, label: "Overlay HUD" },
    { id: "obs" as const, icon: ObsIcon, label: "OBS Studio" },
    { id: "soundboard" as const, icon: Music, label: lang === "en" ? "Soundboard & Voice" : "Soundboard & Mic" },
    { id: "mobile" as const, icon: Smartphone, label: "Mobile Remote" },
    { id: "templates" as const, icon: Sparkles, label: lang === "en" ? "Template Gallery" : "Galeri Template" },
    { id: "general" as const, icon: Settings, label: lang === "en" ? "General & Backup" : "Umum & Backup" },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="flex h-[610px] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#121520] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <h3 className="text-sm font-bold text-white">
            {lang === "en" ? "NumDeck Settings" : "Pengaturan NumDeck"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <div className="grid flex-1 grid-cols-12 overflow-hidden">
          <nav className="col-span-4 space-y-1 border-r border-white/10 bg-[#0e1018] p-3">
            {tabs.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                    tab === item.id
                      ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40"
                      : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                  }`}
                >
                  <Icon size={14} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="col-span-8 space-y-4 overflow-y-auto p-5 text-xs">
            {tab === "keyboard" && (
              <>
                {/* 1. Always-Visible Keyboard Picker (Dropdown + Auto-Detect + Connected Devices List) */}
                <div className="space-y-2.5 rounded-xl border border-sky-500/30 bg-sky-500/[0.06] p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
                        <Usb size={13} className="text-sky-400" />
                        <span>
                          {lang === "en"
                            ? "Select Keyboard for NumDeck"
                            : "Pilih Keyboard yang Digunakan NumDeck"}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-zinc-400">
                        {lang === "en"
                          ? `${keyboards.length} keyboard interface(s) detected — pick All Keyboards or lock onto a 2nd keyboard / external Numpad.`
                          : `${keyboards.length} perangkat keyboard terdeteksi — pilih Semua Keyboard atau kunci ke keyboard ke-2 / Numpad eksternal.`}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDetectingKeyboard((d) => !d)}
                        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
                          detectingKeyboard
                            ? "animate-pulse border-cyan-400 bg-cyan-500/25 text-cyan-200"
                            : "border-sky-500/50 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30"
                        }`}
                      >
                        <Crosshair size={12} />
                        <span>
                          {detectingKeyboard
                            ? lang === "en"
                              ? "Press a key on target KB... (Esc)"
                              : "Tekan 1 tombol di keyboard target..."
                            : lang === "en"
                            ? "Auto-Detect"
                            : "Deteksi Otomatis"}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={refreshKeyboards}
                        title={lang === "en" ? "Refresh connected keyboards" : "Segarkan daftar keyboard"}
                        className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-300 hover:bg-white/10"
                      >
                        <RefreshCw size={13} className={loadingKeyboards ? "animate-spin" : ""} />
                      </button>
                    </div>
                  </div>

                  {/* Quick Dropdown Selector (Always Visible!) */}
                  <select
                    value={
                      kbSettings.mode === "specific_device" && kbSettings.target_device_id
                        ? kbSettings.target_device_id
                        : "__all__"
                    }
                    onChange={(e) => {
                      setDetectingKeyboard(false);
                      const val = e.target.value;
                      if (val === "__all__") {
                        updateKeyboard({ mode: "all_keyboards" });
                        return;
                      }
                      const found = keyboards.find(
                        (k) => k.device_id.toLowerCase() === val.toLowerCase()
                      );
                      if (found) {
                        updateKeyboard({
                          mode: "specific_device",
                          target_device_id: found.device_id,
                          target_vid_pid: found.vid_pid,
                          target_device_name: found.name,
                        });
                      }
                    }}
                    className="w-full rounded-xl border border-white/15 bg-[#0b0d14] px-3 py-2 text-xs font-medium text-white outline-none focus:border-sky-400"
                  >
                    <option value="__all__">
                      {lang === "en"
                        ? "All Connected Keyboards (Default — Full Blocking)"
                        : "Semua Keyboard Terhubung (Default — Blokir Penuh)"}
                    </option>
                    {keyboards.map((kb) => (
                      <option key={kb.device_id} value={kb.device_id}>
                        {kb.name}
                        {kb.vid_pid ? ` (${kb.vid_pid})` : ""}
                      </option>
                    ))}
                    {kbSettings.mode === "specific_device" &&
                      kbSettings.target_device_id &&
                      !keyboards.some(
                        (k) =>
                          k.device_id.toLowerCase() ===
                          kbSettings.target_device_id?.toLowerCase()
                      ) && (
                        <option value={kbSettings.target_device_id}>
                          {kbSettings.target_device_name || kbSettings.target_device_id} (
                          {lang === "en" ? "Disconnected" : "Tidak Terhubung"})
                        </option>
                      )}
                  </select>

                  {/* Clickable Device Cards (Always Visible!) */}
                  <div className="max-h-40 space-y-1 overflow-y-auto pr-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDetectingKeyboard(false);
                        updateKeyboard({ mode: "all_keyboards" });
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                        kbSettings.mode === "all_keyboards"
                          ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-100"
                          : "border-white/10 bg-[#0b0d14] text-zinc-200 hover:border-white/25"
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-semibold">
                          <Keyboard size={12} className="shrink-0 text-sky-400" />
                          <span>
                            {lang === "en"
                              ? "All Keyboards (Default)"
                              : "Semua Keyboard (Default)"}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-zinc-400">
                          {lang === "en"
                            ? "100% key blocking (0 leaks). Best for 1 keyboard or Laptop/TKL + External USB Numpad."
                            : "Blokir tombol 100% (0 bocor). Cocok untuk 1 keyboard atau Laptop/TKL + Numpad Eksternal."}
                        </div>
                      </div>
                      {kbSettings.mode === "all_keyboards" && (
                        <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          <Check size={11} />
                          {lang === "en" ? "Active" : "Aktif"}
                        </span>
                      )}
                    </button>

                    {keyboards.map((kb) => {
                      const isSelected =
                        kbSettings.mode === "specific_device" &&
                        kbSettings.target_device_id?.toLowerCase() ===
                          kb.device_id.toLowerCase();
                      return (
                        <button
                          key={kb.device_id}
                          type="button"
                          onClick={() => {
                            setDetectingKeyboard(false);
                            updateKeyboard({
                              mode: "specific_device",
                              target_device_id: kb.device_id,
                              target_vid_pid: kb.vid_pid,
                              target_device_name: kb.name,
                            });
                          }}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                            isSelected
                              ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-100"
                              : "border-white/10 bg-[#0b0d14] text-zinc-200 hover:border-white/25"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 truncate font-semibold">
                              <Usb size={12} className="shrink-0 text-cyan-400" />
                              <span className="truncate">{kb.name}</span>
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-zinc-400">
                              {kb.vid_pid && <span>{kb.vid_pid}</span>}
                              {kb.key_count > 0 && <span>· {kb.key_count} keys</span>}
                            </div>
                          </div>
                          {isSelected && (
                            <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              <Check size={11} />
                              {lang === "en" ? "Active" : "Aktif"}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {kbSettings.mode === "specific_device" && (
                    <>
                      <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-[#0b0d14] px-3 py-2">
                        <div>
                          <div className="font-semibold text-zinc-100">
                            {lang === "en"
                              ? "Always active on this 2nd keyboard (Ignore NumLock)"
                              : "Selalu aktif di keyboard ini (Abaikan NumLock)"}
                          </div>
                          <div className="text-[10px] text-zinc-400">
                            {lang === "en"
                              ? "Keep NumLock ON on your main keyboard while this 2nd keyboard always triggers NumDeck."
                              : "Keyboard utama tetap bisa mengetik angka (NumLock ON) sementara keyboard terpilih selalu jadi Stream Deck."}
                          </div>
                        </div>
                        <input
                          type="checkbox"
                          checked={kbSettings.dedicated_ignore_numlock}
                          onChange={(e) =>
                            updateKeyboard({ dedicated_ignore_numlock: e.target.checked })
                          }
                          className="ml-2 h-4 w-4 accent-sky-500"
                        />
                      </label>

                      <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-2 text-[10px] leading-relaxed text-amber-200">
                        <Info size={13} className="mt-0.5 shrink-0 text-amber-400" />
                        <span>
                          {lang === "en"
                            ? "2-keyboard isolation uses Windows Raw Input (no kernel driver needed; main keyboard stays 100% untouched). Tip: if your main keyboard has no Numpad, choose 'All Keyboards' + 'Always On' for 100% key blocking."
                            : "Isolasi 2 keyboard memakai Windows Raw Input (tanpa driver tambahan; keyboard utama 100% aman). Tips: jika keyboard utama tidak punya Numpad, pilih 'Semua Keyboard' + mode 'Selalu Aktif' agar tombol asli 100% diblokir."}
                        </span>
                      </div>
                    </>
                  )}
                </div>

                {/* 2. Trigger Key Layout Presets (Use Numpad OR Any Other Keyboard!) */}
                <div className="rounded-xl border border-white/10 bg-[#0b0d14] p-3.5">
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <div className="font-semibold text-zinc-100">
                        {lang === "en"
                          ? "Trigger Key Layout (Numpad or Any Keyboard)"
                          : "Layout Tombol Pemicu (Numpad atau Keyboard Lain)"}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {lang === "en"
                          ? "Use standard Numpad keys or remap the 17 slots to any keys on another keyboard. You can also edit any single slot in the Inspector."
                          : "Pilih preset untuk Numpad atau keyboard biasa (tanpa Numpad). Tiap tombol juga bisa diubah satu-persatu lewat panel Inspektor."}
                      </div>
                    </div>
                    {customTriggerCount > 0 && (
                      <button
                        type="button"
                        onClick={() => updateKeyboard({ custom_triggers: {} })}
                        className="flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] font-medium text-zinc-300 hover:text-amber-300"
                      >
                        <RotateCcw size={10} />
                        {lang === "en" ? "Reset Numpad" : "Reset Numpad"}
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TRIGGER_LAYOUT_PRESETS.map((preset) => {
                      const active = activeTriggerPresetId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            updateKeyboard({ custom_triggers: { ...preset.triggers } });
                            pushToast(
                              "success",
                              lang === "en"
                                ? `Deck layout switched to: ${preset.titleEn}`
                                : `Tampilan & tombol diubah ke: ${preset.titleId}`
                            );
                          }}
                          className={`rounded-lg border px-2.5 py-2 text-left transition-colors ${
                            active
                              ? "border-sky-500/60 bg-sky-500/15"
                              : "border-white/10 bg-[#121622] hover:border-white/25"
                          }`}
                        >
                          <div className="text-[11px] font-semibold text-zinc-100">
                            {lang === "en" ? preset.titleEn : preset.titleId}
                          </div>
                          <div className="mt-0.5 text-[10px] leading-snug text-zinc-400">
                            {lang === "en" ? preset.descEn : preset.descId}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {activeTriggerPresetId === "custom" && (
                    <div className="mt-2 text-[10px] text-sky-300">
                      {lang === "en"
                        ? `Custom trigger mapping active (${customTriggerCount} custom keys).`
                        : `Pemetaan tombol pemicu kustom aktif (${customTriggerCount} tombol kustom).`}
                    </div>
                  )}
                </div>

                {/* 3. Deck Mode Toggle Method */}
                <div>
                  <label className="mb-2 block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    {lang === "en" ? "Deck Mode Toggle Method" : "Cara Mengaktifkan / Mematikan Deck Mode"}
                  </label>
                  <div className="space-y-2">
                    {(
                      [
                        {
                          value: "num_lock_off" as ToggleMode,
                          title:
                            lang === "en"
                              ? "NumLock Sync — Active when NumLock OFF (1 Keyboard)"
                              : "Sinkron NumLock — Aktif saat NumLock MATI (1 Keyboard)",
                          desc:
                            lang === "en"
                              ? "LED ON = normal number typing. LED OFF = Stream Deck active."
                              : "LED nyala = ketik angka normal. LED mati = Stream Deck aktif.",
                        },
                        {
                          value: "always_on" as ToggleMode,
                          title:
                            lang === "en"
                              ? "Always On — External Numpad / Dedicated Keypad Mode"
                              : "Selalu Aktif — Khusus Numpad Eksternal / Keypad USB",
                          desc:
                            lang === "en"
                              ? "Ignores NumLock (works even on auto-NumLock USB numpads) & unlocks NumLock as a 17th shortcut key."
                              : "Mengabaikan NumLock (langsung cocok untuk Numpad eksternal USB) & membuka tombol NumLock jadi slot ke-17.",
                        },
                        {
                          value: "num_lock_on" as ToggleMode,
                          title:
                            lang === "en"
                              ? "NumLock Sync — Active when NumLock ON"
                              : "Sinkron NumLock — Aktif saat NumLock NYALA",
                          desc:
                            lang === "en"
                              ? "LED ON = Stream Deck active. LED OFF = standard navigation."
                              : "LED nyala = Stream Deck aktif. LED mati = mode standar.",
                        },
                        {
                          value: "custom_hotkey" as ToggleMode,
                          title:
                            lang === "en"
                              ? "Custom Toggle Hotkey (Independent of NumLock)"
                              : "Custom Hotkey Toggle (Bebas dari NumLock)",
                          desc:
                            lang === "en"
                              ? "Toggle Deck Mode with any shortcut. Unlocks the NumLock key as a 17th deck slot."
                              : "Toggle Deck Mode dengan shortcut bebas. Tombol NumLock bisa ikut dipetakan sebagai slot ke-17.",
                        },
                      ] as const
                    ).map((opt) => (
                      <label
                        key={opt.value}
                        className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition-colors ${
                          settings.toggle_mode === opt.value
                            ? "border-sky-500/60 bg-sky-500/10"
                            : "border-white/10 bg-[#0b0d14] hover:border-white/20"
                        }`}
                      >
                        <input
                          type="radio"
                          name="toggle_mode"
                          checked={settings.toggle_mode === opt.value}
                          onChange={() => updateSettings({ toggle_mode: opt.value })}
                          className="mt-0.5 accent-sky-500"
                        />
                        <div>
                          <div className="font-semibold text-zinc-100">{opt.title}</div>
                          <div className="mt-0.5 text-[11px] text-zinc-400">{opt.desc}</div>
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                {settings.toggle_mode === "custom_hotkey" && (
                  <div>
                    <label className="mb-1.5 block text-[11px] font-semibold uppercase text-zinc-400">
                      {lang === "en" ? "Toggle Shortcut" : "Shortcut Toggle Deck Mode"}
                    </label>
                    <HotkeyRecorder
                      keys={settings.custom_toggle_hotkey}
                      lang={lang}
                      onChange={(keys) => updateSettings({ custom_toggle_hotkey: keys })}
                    />
                  </div>
                )}

                {kbSettings.mode === "all_keyboards" && (
                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-[#0b0d14] p-3">
                    <div>
                      <div className="font-semibold text-zinc-100">
                        {lang === "en"
                          ? "Block unbound trigger keys in Deck Mode"
                          : "Blokir tombol kosong saat Deck Aktif"}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {lang === "en"
                          ? "Prevents accidental numbers or cursor jumps when pressing empty slots."
                          : "Mencegah angka/kursor bocor saat tidak sengaja menekan slot kosong."}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.suppress_unbound_keys}
                      onChange={(e) =>
                        updateSettings({ suppress_unbound_keys: e.target.checked })
                      }
                      className="h-4 w-4 accent-sky-500"
                    />
                  </label>
                )}
              </>
            )}

            {tab === "hud" && (
              <>
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase text-zinc-400">
                    {lang === "en" ? "Mini Overlay HUD Display Mode" : "Mode Tampilan Mini Overlay HUD"}
                  </label>
                  <select
                    value={settings.hud.mode}
                    onChange={(e) => updateHud({ mode: e.target.value as HudMode })}
                    className="w-full rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-2 text-xs text-white outline-none"
                  >
                    <option value="auto_peek">
                      Auto-Peek ({lang === "en" ? "Flash briefly on switch" : "Muncul sekilas saat toggle/ganti profil"})
                    </option>
                    <option value="pinned">
                      Pinned ({lang === "en" ? "Always visible on top" : "Selalu tampil di atas layar"})
                    </option>
                    <option value="off">Off ({lang === "en" ? "Disabled" : "Nonaktif"})</option>
                  </select>
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-zinc-300">
                    <span>{lang === "en" ? "Auto-Peek Duration" : "Durasi Auto-Peek"}</span>
                    <span className="font-mono text-sky-300">
                      {(settings.hud.peek_duration_ms / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1000}
                    max={6000}
                    step={200}
                    value={settings.hud.peek_duration_ms}
                    onChange={(e) => updateHud({ peek_duration_ms: Number(e.target.value) })}
                    className="w-full accent-sky-500"
                  />
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-zinc-300">
                    <span>{lang === "en" ? "Overlay Size (Scale)" : "Ukuran Overlay (Skala)"}</span>
                    <span className="font-mono text-sky-300">
                      {Math.round((settings.hud.scale ?? 1) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.75}
                    max={1.65}
                    step={0.05}
                    value={settings.hud.scale ?? 1}
                    onChange={(e) => tauriApi.setHudScale(Number(e.target.value))}
                    className="w-full accent-sky-500"
                  />
                  <div className="mt-1.5 flex gap-1.5">
                    {[
                      { label: "80%", val: 0.8 },
                      { label: "100%", val: 1.0 },
                      { label: "120%", val: 1.2 },
                      { label: "145%", val: 1.45 },
                    ].map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => tauriApi.setHudScale(p.val)}
                        className={`rounded-lg border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                          Math.abs((settings.hud.scale ?? 1) - p.val) < 0.04
                            ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                            : "border-white/10 bg-[#0b0d14] text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-zinc-300">
                    <span>
                      {lang === "en"
                        ? "Custom Overlay Opacity (10% – 100%)"
                        : "Transparansi / Opacity Overlay Kustom (10% – 100%)"}
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={10}
                        max={100}
                        step={1}
                        value={Math.round(settings.hud.opacity * 100)}
                        onChange={(e) => {
                          const raw = Number(e.target.value);
                          if (!Number.isFinite(raw)) return;
                          const clamped = Math.max(10, Math.min(100, Math.round(raw)));
                          tauriApi.setHudOpacity(clamped / 100);
                        }}
                        className="w-14 rounded-lg border border-white/15 bg-[#0b0d14] px-2 py-0.5 text-right font-mono text-xs font-semibold text-sky-300 outline-none focus:border-sky-400"
                      />
                      <span className="font-mono text-xs text-zinc-400">%</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={10}
                    max={100}
                    step={1}
                    value={Math.round(settings.hud.opacity * 100)}
                    onChange={(e) =>
                      tauriApi.setHudOpacity(Number(e.target.value) / 100)
                    }
                    className="w-full accent-sky-500"
                  />
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {[
                      { label: "20%", val: 0.2 },
                      { label: "40%", val: 0.4 },
                      { label: "60%", val: 0.6 },
                      { label: "80%", val: 0.8 },
                      { label: "92%", val: 0.92 },
                      { label: "100%", val: 1.0 },
                    ].map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => tauriApi.setHudOpacity(p.val)}
                        className={`rounded-lg border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                          Math.abs(settings.hud.opacity - p.val) < 0.02
                            ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                            : "border-white/10 bg-[#0b0d14] text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-[#0b0d14] p-3">
                  <div>
                    <div className="font-semibold text-zinc-100">
                      {lang === "en"
                        ? "Always on Top (Float above other apps)"
                        : "Selalu di Atas Aplikasi Lain (Always on Top)"}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {lang === "en"
                        ? "ON = stays above all windows. OFF = can sit behind other apps when you focus them."
                        : "Aktif = selalu mengambang di atas semua jendela. Nonaktif = bisa berada di belakang aplikasi lain saat aplikasi lain aktif."}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.hud.always_on_top ?? true}
                    onChange={(e) => tauriApi.setHudAlwaysOnTop(e.target.checked)}
                    className="h-4 w-4 accent-sky-500"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-[#0b0d14] p-3">
                  <div>
                    <div className="font-semibold text-zinc-100">
                      {lang === "en" ? "Minimized Compact Bar (Pinned mode)" : "Mode Minimize (Bar Ringkas)"}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {lang === "en"
                        ? "Shrinks the overlay into a tiny floating status pill."
                        : "Mengecilkan overlay menjadi bar ringkas di layar (bisa diperluas kapan saja)."}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.hud.minimized}
                    onChange={(e) => tauriApi.setHudMinimized(e.target.checked)}
                    className="h-4 w-4 accent-amber-500"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-[#0b0d14] p-3">
                  <div>
                    <div className="font-semibold text-zinc-100">
                      {lang === "en" ? "Click-Through Lock (Pinned mode)" : "Kunci Klik-Tembus (Click-Through)"}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      {lang === "en"
                        ? "Mouse clicks pass straight through the HUD to games/apps underneath."
                        : "Klik mouse menembus HUD ke game atau aplikasi di belakangnya."}
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.hud.click_through}
                    onChange={(e) => updateHud({ click_through: e.target.checked })}
                    className="h-4 w-4 accent-violet-500"
                  />
                </label>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      settings.hud.mode === "off"
                        ? tauriApi.showHud()
                        : tauriApi.hideHud()
                    }
                    className="flex items-center gap-1.5 rounded-xl border border-violet-500/40 bg-violet-500/15 px-3 py-2 text-xs font-semibold text-violet-200 hover:bg-violet-500/25"
                  >
                    {settings.hud.mode === "off" ? <Eye size={13} /> : <EyeOff size={13} />}
                    {settings.hud.mode === "off"
                      ? lang === "en"
                        ? "Show Overlay"
                        : "Tampilkan Overlay"
                      : lang === "en"
                      ? "Hide Overlay"
                      : "Sembunyikan Overlay"}
                  </button>
                  <button
                    type="button"
                    onClick={() => tauriApi.setHudMinimized(!settings.hud.minimized)}
                    className="flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    <Minimize2 size={13} />
                    {settings.hud.minimized
                      ? lang === "en"
                        ? "Restore Full"
                        : "Pulihkan Penuh"
                      : "Minimize"}
                  </button>
                  <button
                    type="button"
                    onClick={() => tauriApi.triggerHudPeek()}
                    className="flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                  >
                    <Eye size={13} />
                    {lang === "en" ? "Preview Auto-Peek" : "Pratinjau HUD"}
                  </button>
                  <button
                    type="button"
                    onClick={() => tauriApi.resetHudPosition()}
                    className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs text-zinc-200 hover:bg-white/10"
                  >
                    <RotateCcw size={13} />
                    {lang === "en" ? "Reset HUD Position" : "Reset Posisi HUD"}
                  </button>
                </div>
              </>
            )}

            {tab === "obs" && (
              <>
                <div className="flex items-start gap-3 rounded-xl border border-rose-500/25 bg-rose-500/[0.06] p-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-[#141722] text-rose-400">
                    <ObsIcon size={20} />
                  </div>
                  <div className="min-w-0">
                    <div className="font-semibold text-zinc-100">
                      OBS Studio WebSocket v5
                    </div>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      {lang === "en"
                        ? "Enable WebSocket Server inside OBS Studio → Tools → WebSocket Server Settings (default port 4455). Full support for Scenes, Studio Mode, Record/Stream/Replay, Audio Mixer, Sources, Filters, Media, Profiles & Hotkeys."
                        : "Aktifkan WebSocket Server di OBS Studio → Tools → WebSocket Server Settings (port default 4455). Mendukung penuh Scene, Studio Mode, Record/Stream/Replay, Audio Mixer, Source, Filter, Media, Profil & Hotkey."}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                      Host
                    </label>
                    <input
                      type="text"
                      value={settings.obs.host}
                      onChange={(e) => updateObs({ host: e.target.value })}
                      className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-3 py-2 font-mono text-xs text-white outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                      Port
                    </label>
                    <input
                      type="number"
                      value={settings.obs.port}
                      onChange={(e) => updateObs({ port: Number(e.target.value) || 4455 })}
                      className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-3 py-2 font-mono text-xs text-white outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                    {lang === "en"
                      ? "Password (optional if authentication is disabled)"
                      : "Password (opsional jika autentikasi dimatikan)"}
                  </label>
                  <input
                    type="password"
                    value={settings.obs.password}
                    onChange={(e) => updateObs({ password: e.target.value })}
                    className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-3 py-2 text-xs text-white outline-none"
                  />
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleTestObs}
                    disabled={testingObs}
                    className="rounded-xl bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-200 ring-1 ring-rose-500/40 hover:bg-rose-500/30 disabled:opacity-50"
                  >
                    {testingObs
                      ? lang === "en"
                        ? "Connecting..."
                        : "Menghubungkan..."
                      : lang === "en"
                      ? "Test OBS Connection"
                      : "Uji Koneksi OBS"}
                  </button>
                  {obsStatus && (
                    <span
                      className={`text-xs ${
                        obsStatus.startsWith("✓") ? "text-emerald-400" : "text-rose-400"
                      }`}
                    >
                      {obsStatus}
                    </span>
                  )}
                </div>
              </>
            )}

            {tab === "soundboard" && (() => {
              const virtualDevices = audioDevices.filter((d) => d.is_virtual);
              const defaultDev = audioDevices.find((d) => d.is_default);
              return (
                <>
                  {/* Header banner */}
                  <div className="flex items-start gap-3 rounded-xl border border-pink-500/30 bg-pink-500/[0.06] p-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-pink-500/35 bg-[#141722] text-pink-400">
                      <Music size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-zinc-100">
                          {lang === "en"
                            ? "Soundboard Routing (Discord / Game Voice Chat)"
                            : "Routing Soundboard ke Discord / Game Voice Chat"}
                        </span>
                        {virtualDevices.length > 0 && (
                          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            {virtualDevices.length}{" "}
                            {lang === "en" ? "Virtual Cable Found" : "Virtual Cable Terdeteksi"}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        {lang === "en"
                          ? "Send Soundboard SFX directly to a Virtual Audio Cable (VB-Cable / VoiceMeeter / Sonar) so friends in Discord & games hear your clips — while Local Monitor lets you hear them in your own headphones simultaneously."
                          : "Arahkan efek suara Soundboard ke Virtual Audio Cable (VB-Cable / VoiceMeeter / Sonar) agar teman di Discord & game ikut mendengar — sambil Local Monitor memutar suaranya di headset kamu secara bersamaan."}
                      </p>
                    </div>
                  </div>

                  {/* Primary Output Device Picker */}
                  <div className="space-y-2 rounded-xl border border-white/10 bg-[#0b0d14] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-zinc-300">
                        <Volume2 size={13} className="text-pink-400" />
                        <span>
                          {lang === "en"
                            ? "Primary Soundboard Output (Voice Chat / Main)"
                            : "Output Utama Soundboard (Discord / Virtual Mic)"}
                        </span>
                      </label>
                      <button
                        type="button"
                        onClick={refreshAudioDevices}
                        disabled={loadingAudioDevices}
                        className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10"
                      >
                        <RefreshCw size={11} className={loadingAudioDevices ? "animate-spin" : ""} />
                        {lang === "en" ? "Refresh" : "Segarkan"}
                      </button>
                    </div>

                    <select
                      value={sbSettings.output_device ?? ""}
                      onChange={(e) =>
                        updateSoundboard({
                          output_device: e.target.value ? e.target.value : null,
                        })
                      }
                      className="w-full rounded-lg border border-white/10 bg-[#141824] px-3 py-2 text-xs text-white outline-none focus:border-pink-500/60"
                    >
                      <option value="">
                        {lang === "en"
                          ? `Windows Default Output${defaultDev ? ` (${defaultDev.name})` : ""}`
                          : `Output Default Windows${defaultDev ? ` (${defaultDev.name})` : ""}`}
                      </option>
                      {audioDevices.map((dev) => (
                        <option key={dev.name} value={dev.name}>
                          {dev.is_virtual ? "★ [Virtual Mic] " : ""}
                          {dev.name}
                          {dev.is_default ? " (Default)" : ""}
                        </option>
                      ))}
                    </select>

                    {virtualDevices.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] text-zinc-500">
                          {lang === "en" ? "Quick pick:" : "Pilih cepat:"}
                        </span>
                        {virtualDevices.map((vd) => (
                          <button
                            key={vd.name}
                            type="button"
                            onClick={() => updateSoundboard({ output_device: vd.name })}
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                              sbSettings.output_device === vd.name
                                ? "border-pink-400/60 bg-pink-500/20 text-pink-200"
                                : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                            }`}
                          >
                            {vd.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Local Monitor (Dual-Output to Headphones) */}
                  <div className="space-y-3 rounded-xl border border-white/10 bg-[#0b0d14] p-3.5">
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <div className="flex items-start gap-2">
                        <Headphones size={15} className="mt-0.5 shrink-0 text-sky-400" />
                        <div>
                          <div className="font-semibold text-zinc-100">
                            {lang === "en"
                              ? "Local Monitor (Hear SFX in Your Headphones)"
                              : "Local Monitor (Ikut Dengar di Headset Sendiri)"}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {lang === "en"
                              ? "Plays a synchronized copy to your headphones when Primary Output is routed to a Virtual Cable. Auto-skips if both are the same device (zero echo)."
                              : "Memutar salinan suara ke headset kamu saat Output Utama diarahkan ke Virtual Cable. Otomatis dilewati jika perangkatnya sama (bebas gema)."}
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={sbSettings.monitor_enabled}
                        onChange={(e) => updateSoundboard({ monitor_enabled: e.target.checked })}
                        className="h-4 w-4 shrink-0 accent-sky-500"
                      />
                    </label>

                    {sbSettings.monitor_enabled && (
                      <div className="space-y-2.5 border-t border-white/10 pt-2.5">
                        <div>
                          <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                            {lang === "en" ? "Monitor Headphones / Speaker" : "Perangkat Monitor (Headset / Speaker)"}
                          </label>
                          <select
                            value={sbSettings.monitor_device ?? ""}
                            onChange={(e) =>
                              updateSoundboard({
                                monitor_device: e.target.value ? e.target.value : null,
                              })
                            }
                            className="w-full rounded-lg border border-white/10 bg-[#141824] px-3 py-1.5 text-xs text-white outline-none focus:border-sky-500/60"
                          >
                            <option value="">
                              {lang === "en"
                                ? `Windows Default Output${defaultDev ? ` (${defaultDev.name})` : ""}`
                                : `Output Default Windows${defaultDev ? ` (${defaultDev.name})` : ""}`}
                            </option>
                            {audioDevices.map((dev) => (
                              <option key={dev.name} value={dev.name}>
                                {dev.name}
                                {dev.is_default ? " (Default)" : ""}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <div className="mb-1 flex justify-between text-[11px] text-zinc-300">
                            <span>
                              {lang === "en" ? "Local Monitor Volume" : "Volume Monitor Headset"}
                            </span>
                            <span className="font-mono text-sky-300">
                              {Math.round(sbSettings.monitor_volume * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.1}
                            max={1.5}
                            step={0.05}
                            value={sbSettings.monitor_volume}
                            onChange={(e) =>
                              updateSoundboard({ monitor_volume: Number(e.target.value) })
                            }
                            className="w-full accent-sky-500"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Test & Stop Buttons */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleTestSoundboard}
                      disabled={testingSoundboard}
                      className="flex items-center gap-1.5 rounded-xl bg-pink-500/20 px-4 py-2 text-xs font-semibold text-pink-200 ring-1 ring-pink-500/40 hover:bg-pink-500/30 disabled:opacity-50"
                    >
                      <Volume2 size={13} />
                      <span>
                        {lang === "en" ? "Play Test Chime" : "Tes Suara Routing"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => tauriApi.stopAllSounds().catch(() => {})}
                      className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-white/10"
                    >
                      <Square size={12} className="text-rose-400" />
                      <span>{lang === "en" ? "Stop All SFX" : "Stop Semua SFX"}</span>
                    </button>
                  </div>

                  {/* Setup Guide for Discord / Game Voice Chat */}
                  <div className="rounded-xl border border-sky-500/25 bg-sky-500/[0.05] p-3 text-[11px] text-zinc-300">
                    <div className="flex items-center justify-between gap-2 font-semibold text-sky-200">
                      <span className="flex items-center gap-1.5">
                        <Info size={13} />
                        {lang === "en"
                          ? "Quick Setup for Discord / Game Voice Chat"
                          : "Panduan Cepat agar Terdengar di Discord / Game"}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          tauriApi
                            .testAction({ type: "open_url", url: "https://vb-audio.com/Cable/" })
                            .catch(() => {})
                        }
                        className="flex items-center gap-1 rounded-md border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-sky-200 hover:bg-sky-500/25"
                      >
                        <span>VB-Cable (Free)</span>
                        <ExternalLink size={10} />
                      </button>
                    </div>
                    <ol className="mt-1.5 list-decimal space-y-1 pl-4 text-zinc-400">
                      <li>
                        {lang === "en"
                          ? "Install VB-Cable (free) or VoiceMeeter so Windows has a Virtual Audio Cable."
                          : "Install VB-Cable (gratis) atau VoiceMeeter agar Windows punya Virtual Audio Cable."}
                      </li>
                      <li>
                        {lang === "en"
                          ? "Set Primary Soundboard Output above to CABLE Input (VB-Audio Virtual Cable) and keep Local Monitor ON."
                          : "Pilih Output Utama di atas ke CABLE Input (VB-Audio Virtual Cable) dan biarkan Local Monitor AKTIF."}
                      </li>
                      <li>
                        {lang === "en"
                          ? "Route your real mic + CABLE Output in VoiceMeeter / OBS / Discord Input Device so voice + SFX mix seamlessly."
                          : "Gabungkan mic asli + CABLE Output via VoiceMeeter / OBS, atau pilih CABLE Output sebagai Input di Discord / Game."}
                      </li>
                    </ol>
                  </div>
                </>
              );
            })()}

            {tab === "mobile" && (
              <MobileRemoteTab
                settings={mobileSettings}
                runtimeStatus={snapshot.mobile_status}
                lang={lang}
                onUpdate={updateMobile}
                onApplySnapshot={applySnapshot}
                onToast={pushToast}
              />
            )}

            {tab === "templates" && <TemplateGalleryView lang={lang} />}

            {tab === "general" && (
              <>
                {/* Theme Mode Switcher: Dark / Light / System */}
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase text-zinc-400">
                    {lang === "en" ? "Appearance Theme" : "Tema Tampilan"}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "dark" as ThemeMode, icon: Moon, label: lang === "en" ? "Dark" : "Gelap" },
                        { id: "light" as ThemeMode, icon: Sun, label: lang === "en" ? "Light" : "Terang" },
                        { id: "system" as ThemeMode, icon: Monitor, label: lang === "en" ? "System" : "Sistem" },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      const active = (settings.theme ?? "dark") === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateSettings({ theme: opt.id })}
                          className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                            active
                              ? "border-sky-500/60 bg-sky-500/15 text-sky-200"
                              : "border-white/10 bg-[#0b0d14] text-zinc-400 hover:border-white/20 hover:text-zinc-200"
                          }`}
                        >
                          <Icon size={14} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase text-zinc-400">
                    <Globe size={12} className="text-sky-400" />
                    <span>
                      {lang === "en" ? "Interface Language" : "Bahasa Antarmuka"}
                    </span>
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: "en" as const, label: "English", sub: "Default" },
                        { id: "id" as const, label: "Bahasa Indonesia", sub: "Indonesia" },
                      ] as const
                    ).map((opt) => {
                      const active = (settings.language === "id" ? "id" : "en") === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updateSettings({ language: opt.id })}
                          className={`flex items-center justify-between rounded-xl border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                            active
                              ? "border-sky-500/60 bg-sky-500/15 text-sky-200"
                              : "border-white/10 bg-[#0b0d14] text-zinc-400 hover:border-white/20 hover:text-zinc-200"
                          }`}
                        >
                          <span>{opt.label}</span>
                          <span className="font-mono text-[10px] font-normal opacity-75">
                            {opt.sub}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-[#0b0d14] p-3">
                    <div>
                      <div className="font-semibold text-zinc-100">
                        {lang === "en" ? "Launch at Windows Startup" : "Jalankan otomatis saat Windows nyala"}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {lang === "en"
                          ? "Starts NumDeck automatically when you sign in."
                          : "Otomatis aktif di latar belakang setiap kali login Windows."}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.autostart}
                      onChange={(e) => updateSettings({ autostart: e.target.checked })}
                      className="h-4 w-4 accent-sky-500"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-[#0b0d14] p-3">
                    <div>
                      <div className="font-semibold text-zinc-100">
                        {lang === "en" ? "Minimize to System Tray on Close" : "Sembunyikan ke System Tray saat ditutup"}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {lang === "en"
                          ? "Keeps Numpad shortcuts running cleanly in the background."
                          : "Tombol X tidak mematikan shortcut Numpad — tetap berjalan di Tray."}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.minimize_to_tray}
                      onChange={(e) => updateSettings({ minimize_to_tray: e.target.checked })}
                      className="h-4 w-4 accent-sky-500"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-[#0b0d14] p-3">
                    <div>
                      <div className="font-semibold text-zinc-100">
                        {lang === "en" ? "Start Minimized in System Tray" : "Mulai langsung di System Tray"}
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={settings.start_minimized}
                      onChange={(e) => updateSettings({ start_minimized: e.target.checked })}
                      className="h-4 w-4 accent-sky-500"
                    />
                  </label>
                </div>

                {/* Profile Template Export / Import */}
                <div className="rounded-xl border border-white/10 bg-[#0b0d14] p-3.5">
                  <div className="font-semibold text-zinc-200">
                    {lang === "en" ? "Profile Templates (Share & Reuse)" : "Template Profil (Import & Export)"}
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    {lang === "en"
                      ? "Export a single profile layout as a template or import one without overwriting existing profiles."
                      : "Simpan satu layout profil sebagai template atau muat template baru tanpa menimpa profil lain."}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <select
                      value={exportProfileId || snapshot.active_profile_id}
                      onChange={(e) => setExportProfileId(e.target.value)}
                      className="min-w-[130px] flex-1 rounded-lg border border-white/10 bg-[#141824] px-2.5 py-1.5 text-xs text-zinc-100 outline-none"
                    >
                      {snapshot.config.profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleExportTemplate}
                      className="flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25"
                    >
                      <FileDown size={13} />
                      Export Template
                    </button>
                    <button
                      type="button"
                      onClick={handleImportTemplate}
                      className="flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <FileUp size={13} />
                      Import Template
                    </button>
                  </div>
                </div>

                {/* Full Backup & Restore */}
                <div className="rounded-xl border border-white/10 bg-[#0b0d14] p-3.5">
                  <div className="mb-2 font-semibold text-zinc-200">
                    {lang === "en" ? "Full Backup & Restore (All Profiles & Settings)" : "Backup & Pulihkan Semua Konfigurasi"}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleExport}
                      className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                    >
                      <Download size={13} />
                      {lang === "en" ? "Export All JSON" : "Export Semua JSON"}
                    </button>
                    <button
                      type="button"
                      onClick={handleImport}
                      className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                    >
                      <Upload size={13} />
                      {lang === "en" ? "Import All JSON" : "Import Semua JSON"}
                    </button>
                  </div>
                </div>

                {/* Reset Controls with Safe Inline Confirmation */}
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                    <RotateCcw size={13} />
                    <span>{lang === "en" ? "Reset Configuration" : "Reset Pengaturan & Data"}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-zinc-400">
                    {lang === "en"
                      ? "Reset only app settings (keeps all your keys & profiles) or perform a full factory reset."
                      : "Reset pengaturan saja (tombol & profil tetap aman) atau kembalikan seluruh aplikasi ke bawaan pabrik."}
                  </p>

                  {confirmReset ? (
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2">
                      <span className="flex items-center gap-1.5 text-[11px] font-medium text-rose-200">
                        <AlertTriangle size={13} />
                        {confirmReset === "settings"
                          ? lang === "en"
                            ? "Reset all settings to defaults?"
                            : "Yakin reset pengaturan ke default?"
                          : lang === "en"
                          ? "Delete custom profiles & reset everything?"
                          : "Yakin hapus semua kustomisasi & reset pabrik?"}
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={handleConfirmReset}
                          className="nd-keep-white rounded-md bg-rose-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-400"
                        >
                          {lang === "en" ? "Yes, Reset" : "Ya, Reset"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmReset(null)}
                          className="rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-white/10"
                        >
                          {lang === "en" ? "Cancel" : "Batal"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmReset("settings")}
                        className="flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/25"
                      >
                        <RotateCcw size={12} />
                        {lang === "en" ? "Reset Settings Only" : "Reset Pengaturan Saja"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset("all")}
                        className="flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
                      >
                        <AlertTriangle size={12} />
                        {lang === "en" ? "Factory Reset All" : "Reset Semua ke Default"}
                      </button>
                    </div>
                  )}
                </div>

                {/* About, MIT License & Support Links (Ko-fi / Saweria) */}
                <div className="rounded-xl border border-sky-500/25 bg-sky-500/[0.06] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
                      <Heart size={13} className="text-rose-400" />
                      <span>
                        {lang === "en"
                          ? "About & Support NumDeck Wann"
                          : "Tentang & Dukung NumDeck Wann"}
                      </span>
                    </div>
                    <span className="rounded-full border border-sky-500/35 bg-sky-500/15 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-300">
                      v0.1.0 · MIT License
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    {lang === "en"
                      ? "Free & open-source under the MIT License. If NumDeck helps your setup, you can support the developer:"
                      : "Gratis & open-source dengan lisensi MIT. Jika NumDeck membantu aktivitas Anda, dukung pengembangan di:"}
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        tauriApi
                          .testAction({ type: "open_url", url: "https://ko-fi.com/Y1B72CKMS5" })
                          .catch(() => {})
                      }
                      className="flex items-center gap-1.5 rounded-lg border border-sky-400/45 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-200 transition-colors hover:bg-sky-500/30"
                    >
                      <Heart size={12} className="text-sky-300" />
                      <span>Support on Ko-fi</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        tauriApi
                          .testAction({ type: "open_url", url: "https://saweria.co/itswann" })
                          .catch(() => {})
                      }
                      className="flex items-center gap-1.5 rounded-lg border border-amber-400/45 bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-500/30"
                    >
                      <Heart size={12} className="text-amber-300" />
                      <span>Support on Saweria</span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-rose-500/25 bg-rose-950/20 p-3.5">
                  <div>
                    <div className="font-semibold text-rose-200">
                      {lang === "en" ? "Shut Down NumDeck Completely" : "Matikan NumDeck Sepenuhnya"}
                    </div>
                    <div className="text-[11px] text-rose-300/75">
                      {lang === "en"
                        ? "Exits NumDeck from background & System Tray and stops keyboard hook."
                        : "Keluar penuh dari latar belakang & System Tray serta menghentikan hook Numpad."}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => tauriApi.quitApp()}
                    className="flex shrink-0 items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-500/30"
                  >
                    <Power size={13} />
                    {lang === "en" ? "Quit App" : "Keluar"}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

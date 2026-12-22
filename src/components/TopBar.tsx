import {
  Eye,
  EyeOff,
  Globe,
  Keyboard,
  Lock,
  LockOpen,
  Maximize2,
  Minimize2,
  Moon,
  Pin,
  PinOff,
  Plus,
  Power,
  Settings,
  Sliders,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
} from "lucide-react";
import { t } from "../lib/i18n";
import { getKeyboardSettings } from "../lib/numpadLayout";
import { formatDurationCompact } from "../lib/obsStatus";
import { tauriApi } from "../lib/tauriApi";
import { getActiveProfile, useDeckStore } from "../store/useDeckStore";
import type { HudMode } from "../types/deck";
import { NumDeckLogo } from "./NumDeckLogo";
import { ObsIcon } from "./ObsIcon";
import type { SettingsTabId } from "./SettingsModal";

interface TopBarProps {
  onOpenProfiles: () => void;
  onOpenSettings: (tab?: SettingsTabId) => void;
}

export function TopBar({ onOpenProfiles, onOpenSettings }: TopBarProps) {
  const snapshot = useDeckStore((s) => s.snapshot);
  const applySnapshot = useDeckStore((s) => s.applySnapshot);
  const mutateConfig = useDeckStore((s) => s.mutateConfig);
  const pushToast = useDeckStore((s) => s.pushToast);

  if (!snapshot) return null;

  const lang = snapshot.config.settings.language;
  const theme = snapshot.config.settings.theme ?? "dark";
  const profile = getActiveProfile(snapshot);
  const hudMode = snapshot.config.settings.hud.mode;
  const hudAlwaysOnTop = snapshot.config.settings.hud.always_on_top ?? true;
  const kbSettings = getKeyboardSettings(snapshot.config.settings);
  const customTriggerCount = Object.keys(kbSettings.custom_triggers).length;

  const toggleThemeQuick = () => {
    const isCurrentlyLight =
      theme === "light" ||
      (theme === "system" &&
        !window.matchMedia("(prefers-color-scheme: dark)").matches);
    mutateConfig((cfg) => {
      cfg.settings.theme = isCurrentlyLight ? "dark" : "light";
    });
  };

  const toggleLanguageQuick = () => {
    mutateConfig((cfg) => {
      cfg.settings.language = cfg.settings.language === "id" ? "en" : "id";
    });
  };

  const toggleDeckMode = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.blur();
    const next = await tauriApi.setDeckActive(!snapshot.deck_active);
    applySnapshot(next);
  };

  const cycleHudMode = async () => {
    const next: HudMode =
      hudMode === "auto_peek" ? "pinned" : hudMode === "pinned" ? "off" : "auto_peek";
    await tauriApi.setHudMode(next);
    if (next === "auto_peek") {
      await tauriApi.triggerHudPeek();
    }
  };

  const handleAddPage = async () => {
    if (!profile) return;
    const newIndex = profile.pages.length;
    await mutateConfig((cfg) => {
      const p = cfg.profiles.find((x) => x.id === profile.id);
      if (!p) return;
      p.pages.push({
        id: `page-${Date.now().toString(36)}`,
        name: `${t(lang, "rootPage")} ${p.pages.length + 1}`,
        bindings: {},
      });
    });
    await tauriApi.switchPage(newIndex);
  };

  const handleDeleteCurrentPage = async () => {
    if (!profile || profile.pages.length <= 1) return;
    const idx = snapshot.active_page_index;
    await mutateConfig((cfg) => {
      const p = cfg.profiles.find((x) => x.id === profile.id);
      if (!p || p.pages.length <= 1) return;
      p.pages.splice(idx, 1);
    });
    await tauriApi.switchPage(Math.max(0, idx - 1));
    pushToast("info", lang === "en" ? "Page deleted" : "Halaman dihapus");
  };

  const toggleHint =
    kbSettings.mode === "specific_device" && kbSettings.dedicated_ignore_numlock
      ? lang === "en"
        ? `Dedicated keyboard (${kbSettings.target_device_name ?? "not selected"}) — click to pause/resume`
        : `Keyboard khusus (${kbSettings.target_device_name ?? "belum dipilih"}) — klik untuk jeda/aktifkan`
      : snapshot.config.settings.toggle_mode === "always_on"
      ? lang === "en"
        ? "Always On (External Numpad mode) — click to pause/resume"
        : "Selalu Aktif (Mode Numpad Eksternal) — klik untuk jeda/aktifkan"
      : snapshot.config.settings.toggle_mode === "num_lock_off"
      ? t(lang, "numlockHintOff")
      : snapshot.config.settings.toggle_mode === "num_lock_on"
      ? t(lang, "numlockHintOn")
      : `${t(lang, "hotkeyHint")}: ${snapshot.config.settings.custom_toggle_hotkey.join("+")}`;

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] bg-[#10131c] px-4">
      {/* Brand + Deck Mode Status Pill */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <NumDeckLogo size={34} className="shrink-0 drop-shadow-[0_4px_12px_rgba(56,189,248,0.22)]" />
          <div>
            <div className="text-sm font-bold tracking-tight text-white">NumDeck</div>
            <div className="text-[10px] leading-none text-zinc-500">Wann</div>
          </div>
        </div>

        <div className="h-6 w-px bg-white/10" />

        <button
          type="button"
          onClick={toggleDeckMode}
          title={toggleHint}
          className={[
            "flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all",
            snapshot.deck_active
              ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.22)] hover:bg-emerald-500/25"
              : "border-zinc-700 bg-zinc-800/70 text-zinc-400 hover:border-zinc-500 hover:text-zinc-200",
          ].join(" ")}
        >
          <Power size={13} />
          <span>{snapshot.deck_active ? t(lang, "deckActive") : t(lang, "deckStandby")}</span>
        </button>

        {(kbSettings.mode === "specific_device" ||
          snapshot.config.settings.toggle_mode === "always_on" ||
          customTriggerCount > 0) && (
          <button
            type="button"
            onClick={() => onOpenSettings("keyboard")}
            title={
              lang === "en"
                ? "Configure Multi-Keyboard / Trigger Keys"
                : "Atur Multi-Keyboard / Tombol Pemicu"
            }
            className="hidden items-center gap-1.5 rounded-full border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-300 transition-colors hover:bg-sky-500/20 xl:flex"
          >
            <Keyboard size={12} />
            <span className="max-w-[130px] truncate">
              {kbSettings.mode === "specific_device"
                ? kbSettings.target_device_name ||
                  (lang === "en" ? "Pick 2nd KB" : "Pilih Keyboard Ke-2")
                : snapshot.config.settings.toggle_mode === "always_on"
                ? lang === "en"
                  ? "External Numpad"
                  : "Numpad Eksternal"
                : `${customTriggerCount} Custom`}
            </span>
          </button>
        )}

        {snapshot.obs_status?.connected && (
          <div
            title={
              snapshot.obs_status.current_scene
                ? `OBS Connected · Scene: ${snapshot.obs_status.current_scene}`
                : "OBS Studio Connected"
            }
            className={`hidden shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 font-mono text-[10px] font-bold lg:flex ${
              snapshot.obs_status.streaming ||
              (snapshot.obs_status.recording && !snapshot.obs_status.recording_paused)
                ? "border-rose-500/45 bg-rose-500/15 text-rose-300"
                : snapshot.obs_status.recording_paused
                ? "border-amber-500/45 bg-amber-500/15 text-amber-300"
                : "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
            }`}
          >
            <ObsIcon size={12} />
            {snapshot.obs_status.streaming && (
              <span>LIVE {formatDurationCompact(snapshot.obs_status.stream_seconds)}</span>
            )}
            {snapshot.obs_status.recording && (
              <span>
                {snapshot.obs_status.recording_paused ? "PAUSE " : "REC "}
                {formatDurationCompact(snapshot.obs_status.record_seconds)}
              </span>
            )}
            {!snapshot.obs_status.streaming && !snapshot.obs_status.recording && (
              <span>OBS{snapshot.obs_status.current_scene ? ` · ${snapshot.obs_status.current_scene}` : ""}</span>
            )}
          </div>
        )}
      </div>

      {/* Profile Selector + Page Switcher */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0b0d14] p-1">
          <select
            value={snapshot.active_profile_id}
            onChange={(e) => tauriApi.switchProfile(e.target.value, true)}
            className="bg-transparent px-2 py-1 text-xs font-medium text-zinc-100 outline-none"
          >
            {snapshot.config.profiles.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#121622] text-zinc-100">
                {p.name}
                {p.linked_apps.length > 0 ? ` (${p.linked_apps[0]})` : ""}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() =>
              tauriApi.setManualProfileOverride(!snapshot.manual_profile_override)
            }
            title={
              snapshot.manual_profile_override
                ? t(lang, "manualPinActive")
                : t(lang, "autoSwitchActive")
            }
            className={`rounded-lg p-1.5 text-xs transition-colors ${
              snapshot.manual_profile_override
                ? "bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                : "bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
            }`}
          >
            {snapshot.manual_profile_override ? <Pin size={13} /> : <Sparkles size={13} />}
          </button>

          <button
            type="button"
            onClick={onOpenProfiles}
            title={t(lang, "manageProfiles")}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <Sliders size={13} />
          </button>
        </div>

        {/* Page Tabs */}
        {profile && (
          <div className="flex items-center gap-1 rounded-xl border border-white/10 bg-[#0b0d14] p-1">
            {profile.pages.map((page, idx) => {
              const active =
                idx === snapshot.active_page_index && snapshot.folder_breadcrumbs.length === 0;
              return (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => tauriApi.switchPage(idx)}
                  title={page.name}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "bg-indigo-500/25 text-indigo-200 ring-1 ring-indigo-400/40"
                      : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                  }`}
                >
                  {idx + 1}
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleAddPage}
              title={t(lang, "addPage")}
              className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <Plus size={14} />
            </button>
            {profile.pages.length > 1 && snapshot.folder_breadcrumbs.length === 0 && (
              <button
                type="button"
                onClick={handleDeleteCurrentPage}
                title={lang === "en" ? "Delete current page" : "Hapus halaman ini"}
                className="rounded-lg p-1 text-zinc-500 hover:bg-rose-500/15 hover:text-rose-400"
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right Controls: HUD Quick Controls (Mode + Minimize + Hide/Show) + Settings */}
      <div className="flex items-center gap-2">
        <div className="flex items-center rounded-xl border border-white/10 bg-[#0b0d14] p-0.5">
          <button
            type="button"
            onClick={cycleHudMode}
            title={lang === "en" ? "Cycle HUD mode" : "Ganti mode HUD"}
            className={[
              "flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors",
              hudMode === "pinned"
                ? "bg-violet-500/20 text-violet-200"
                : hudMode === "auto_peek"
                ? "bg-sky-500/15 text-sky-200"
                : "text-zinc-400 hover:text-zinc-200",
            ].join(" ")}
          >
            {hudMode === "off" ? <EyeOff size={13} /> : <Eye size={13} />}
            <span>
              {hudMode === "pinned"
                ? t(lang, "hudPinned")
                : hudMode === "auto_peek"
                ? t(lang, "hudAutoPeek")
                : t(lang, "hudOff")}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              tauriApi.setHudMinimized(
                hudMode === "pinned" ? !snapshot.config.settings.hud.minimized : true
              )
            }
            title={
              hudMode === "pinned" && snapshot.config.settings.hud.minimized
                ? lang === "en"
                  ? "Restore Overlay HUD"
                  : "Pulihkan Overlay HUD"
                : lang === "en"
                ? "Minimize Overlay to Compact Bar"
                : "Minimize Overlay ke Bar Ringkas"
            }
            className={`rounded-lg p-1.5 transition-colors ${
              hudMode === "pinned" && snapshot.config.settings.hud.minimized
                ? "bg-amber-500/20 text-amber-300"
                : "text-zinc-400 hover:bg-white/10 hover:text-white"
            }`}
          >
            {hudMode === "pinned" && snapshot.config.settings.hud.minimized ? (
              <Maximize2 size={13} />
            ) : (
              <Minimize2 size={13} />
            )}
          </button>

          <button
            type="button"
            onClick={() => tauriApi.setHudAlwaysOnTop(!hudAlwaysOnTop)}
            title={
              hudAlwaysOnTop
                ? lang === "en"
                  ? "Overlay Always on Top: ON (click to allow behind other apps)"
                  : "Overlay Selalu di Atas (Always on Top): AKTIF (klik agar bisa di belakang aplikasi lain)"
                : lang === "en"
                ? "Overlay Always on Top: OFF — can sit behind other apps (click to pin on top)"
                : "Overlay Bisa di Belakang Aplikasi Lain (klik untuk mengaktifkan Always on Top)"
            }
            className={`rounded-lg p-1.5 transition-colors ${
              hudAlwaysOnTop
                ? "bg-sky-500/20 text-sky-300 hover:bg-sky-500/30"
                : "text-zinc-400 hover:bg-white/10 hover:text-white"
            }`}
          >
            {hudAlwaysOnTop ? <Pin size={13} /> : <PinOff size={13} />}
          </button>

          <button
            type="button"
            onClick={() =>
              tauriApi.setHudClickThrough(!snapshot.config.settings.hud.click_through)
            }
            title={
              snapshot.config.settings.hud.click_through
                ? lang === "en"
                  ? "Click-Through Locked (click to unlock HUD interaction)"
                  : "Klik-Tembus Terkunci (klik untuk buka kunci agar tombol/border HUD bisa diklik)"
                : lang === "en"
                ? "Lock HUD Click-Through"
                : "Kunci Klik-Tembus HUD"
            }
            className={`rounded-lg p-1.5 transition-colors ${
              snapshot.config.settings.hud.click_through
                ? "bg-amber-500/25 text-amber-300 ring-1 ring-amber-400/40 hover:bg-amber-500/35"
                : "text-zinc-400 hover:bg-white/10 hover:text-white"
            }`}
          >
            {snapshot.config.settings.hud.click_through ? (
              <Lock size={13} />
            ) : (
              <LockOpen size={13} />
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              hudMode === "off" ? tauriApi.showHud() : tauriApi.hideHud()
            }
            title={
              hudMode === "off"
                ? lang === "en"
                  ? "Show Overlay HUD"
                  : "Tampilkan Overlay HUD"
                : lang === "en"
                ? "Hide Overlay HUD"
                : "Sembunyikan Overlay HUD"
            }
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            {hudMode === "off" ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
        </div>

        <button
          type="button"
          onClick={toggleLanguageQuick}
          title={
            lang === "id"
              ? "Ganti Bahasa ke English"
              : "Switch Language to Bahasa Indonesia"
          }
          className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2 py-1.5 font-mono text-[11px] font-semibold uppercase text-zinc-200 transition-colors hover:border-white/20 hover:bg-white/10"
        >
          <Globe size={13} className="text-sky-400" />
          <span>{lang === "id" ? "ID" : "EN"}</span>
        </button>

        <button
          type="button"
          onClick={toggleThemeQuick}
          title={
            theme === "light"
              ? lang === "en"
                ? "Switch to Dark Mode"
                : "Ganti ke Mode Gelap"
              : lang === "en"
              ? "Switch to Light Mode"
              : "Ganti ke Mode Terang"
          }
          className="flex items-center justify-center rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-200 transition-colors hover:border-white/20 hover:bg-white/10"
        >
          {theme === "light" ? (
            <Moon size={14} className="text-indigo-500" />
          ) : (
            <Sun size={14} className="text-amber-300" />
          )}
        </button>

        {(() => {
          const mRunning = Boolean(snapshot.mobile_status?.running);
          const mCount = snapshot.mobile_status?.connected_clients ?? 0;
          const mConnected = mRunning && mCount > 0;
          return (
            <button
              type="button"
              onClick={() => onOpenSettings("mobile")}
              title={
                mConnected
                  ? lang === "en"
                    ? `Phone connected (${mCount} device${mCount > 1 ? "s" : ""}) — click for Mobile Remote settings`
                    : `HP tersambung (${mCount} perangkat) — klik untuk pengaturan Mobile Remote`
                  : mRunning
                  ? lang === "en"
                    ? "Mobile Remote ready (waiting for phone) — click to show QR Code"
                    : "Mobile Remote aktif (menunggu HP) — klik untuk tampilkan QR Code"
                  : lang === "en"
                  ? "Mobile Remote OFF — click to connect your phone"
                  : "Mobile Remote MATI — klik untuk sambungkan HP"
              }
              className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-all ${
                mConnected
                  ? "border-emerald-500/55 bg-emerald-500/15 text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.25)] hover:bg-emerald-500/25"
                  : mRunning
                  ? "border-sky-500/40 bg-sky-500/12 text-sky-300 hover:bg-sky-500/20"
                  : "border-white/10 bg-white/5 text-zinc-400 hover:border-white/20 hover:bg-white/10 hover:text-zinc-200"
              }`}
            >
              {mConnected && (
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
              )}
              <Smartphone size={13} />
              {mConnected ? (
                <span className="font-mono text-[10px] font-bold">
                  {lang === "en" ? `Mobile · ${mCount}` : `HP · ${mCount}`}
                </span>
              ) : mRunning ? (
                <span className="font-mono text-[10px] font-bold">LAN</span>
              ) : null}
            </button>
          );
        })()}

        <button
          type="button"
          onClick={() => onOpenSettings("keyboard")}
          title={t(lang, "settings")}
          className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-white/20 hover:bg-white/10"
        >
          <Settings size={14} />
          <span>{t(lang, "settings")}</span>
        </button>
      </div>
    </header>
  );
}

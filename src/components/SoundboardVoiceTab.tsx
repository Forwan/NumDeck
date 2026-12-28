import {
  CheckCircle2,
  Download,
  ExternalLink,
  Gamepad2,
  Headphones,
  Info,
  Mic,
  Music,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Square,
  Volume2,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { tauriApi } from "../lib/tauriApi";
import type { Lang, SoundboardSettings, VoiceBridgeStatus } from "../types/deck";

interface SoundboardVoiceTabProps {
  settings: SoundboardSettings;
  lang: Lang;
  onUpdate: (patch: Partial<SoundboardSettings>) => void;
  onToast: (kind: "info" | "success" | "error", message: string) => void;
}

export function SoundboardVoiceTab({
  settings,
  lang,
  onUpdate,
  onToast,
}: SoundboardVoiceTabProps) {
  const [status, setStatus] = useState<VoiceBridgeStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [togglingBridge, setTogglingBridge] = useState(false);
  const [installingDriver, setInstallingDriver] = useState(false);
  const [testingSoundboard, setTestingSoundboard] = useState(false);
  const [restoringMic, setRestoringMic] = useState(false);
  const [liveMicLevel, setLiveMicLevel] = useState(0);
  const [installNotice, setInstallNotice] = useState<string | null>(null);

  const refreshStatus = useCallback(async () => {
    setLoading(true);
    try {
      const next = await tauriApi.getVoiceBridgeStatus();
      setStatus(next);
      setLiveMicLevel(next.mic_level);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  // Smooth lightweight mic activity bar ONLY while this tab is mounted & bridge is active
  useEffect(() => {
    if (!status?.active) {
      setLiveMicLevel(0);
      return;
    }
    let alive = true;
    const timer = window.setInterval(async () => {
      try {
        const lvl = await tauriApi.getVoiceBridgeLevel();
        if (alive) setLiveMicLevel(Math.max(0, Math.min(1, lvl)));
      } catch {
        // ignore
      }
    }, 90);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [status?.active]);

  const audioDevices = status?.output_devices ?? [];
  const inputDevices = status?.input_devices ?? [];
  const physicalMics = useMemo(() => inputDevices.filter((d) => !d.is_virtual), [inputDevices]);
  const virtualOutputs = useMemo(() => audioDevices.filter((d) => d.is_virtual), [audioDevices]);
  const defaultOut = useMemo(() => audioDevices.find((d) => d.is_default), [audioDevices]);

  const hasVirtualCable = Boolean(status?.has_virtual_cable);
  const bridgeActive = Boolean(status?.active);
  const micGain = settings.voice_bridge_mic_gain ?? 1.0;
  const autoDefaultMic = settings.voice_bridge_auto_default_mic ?? true;

  const handleToggleBridge = async (enable: boolean) => {
    setTogglingBridge(true);
    try {
      const next = await tauriApi.setVoiceBridgeEnabled(enable);
      setStatus(next);
      if (enable && next.active) {
        onToast(
          "success",
          lang === "en"
            ? next.default_mic_switched
              ? `Connected! Discord & Games now hear your Mic + Soundboard (${next.virtual_capture_name ?? "Virtual Mic"})`
              : `Voice Bridge ON: Mic + Soundboard mixed to ${next.virtual_render_name ?? "Virtual Cable"}`
            : next.default_mic_switched
            ? `Tersambung! Discord & Game sekarang mendengar Mic + Soundboard kamu (${next.virtual_capture_name ?? "Virtual Mic"})`
            : `Voice Bridge AKTIF: Mic + Soundboard digabung ke ${next.virtual_render_name ?? "Virtual Cable"}`
        );
      } else if (!enable) {
        onToast(
          "info",
          lang === "en"
            ? "Voice Bridge OFF — your original real microphone was restored"
            : "Voice Bridge MATI — mic asli kamu sudah dikembalikan seperti semula"
        );
      } else if (next.last_error) {
        onToast("error", next.last_error);
      }
    } catch (err) {
      onToast("error", String(err));
    } finally {
      setTogglingBridge(false);
    }
  };

  const handleAutoInstallVbCable = async () => {
    setInstallingDriver(true);
    setInstallNotice(null);
    try {
      const res = await tauriApi.installVbCable();
      setInstallNotice(res.message);
      if (res.virtual_cable_detected) {
        onToast(
          "success",
          lang === "en"
            ? "VB-Cable installed & ready! You can turn on Auto-Connect now."
            : "VB-Cable berhasil terpasang & siap! Sekarang kamu bisa nyalakan Auto-Connect."
        );
      } else {
        onToast("info", res.message);
      }
      await refreshStatus();
    } catch (err) {
      const msg = String(err);
      setInstallNotice(msg);
      onToast("error", msg);
    } finally {
      setInstallingDriver(false);
    }
  };

  const handleTestSoundboard = async () => {
    setTestingSoundboard(true);
    try {
      const routed = await tauriApi.testSoundboardRouting();
      onToast(
        "success",
        lang === "en"
          ? `Test chime sent to: ${routed}`
          : `Suara tes dikirim ke: ${routed}`
      );
    } catch (err) {
      onToast("error", String(err));
    } finally {
      setTestingSoundboard(false);
    }
  };

  const handleRestoreOriginalMic = async () => {
    setRestoringMic(true);
    try {
      const micName = await tauriApi.restoreOriginalMic();
      await refreshStatus();
      onToast(
        "success",
        lang === "en"
          ? `Restored Windows Default Mic to: ${micName}`
          : `Default Mic Windows dikembalikan ke: ${micName}`
      );
    } catch (err) {
      onToast("error", String(err));
    } finally {
      setRestoringMic(false);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* ── HERO CARD: Auto-Connect Voice Bridge (Real Mic + Soundboard -> Discord / Game) ── */}
      <div
        className={`rounded-xl border p-3.5 transition-colors ${
          bridgeActive
            ? "border-emerald-500/45 bg-emerald-500/[0.07]"
            : hasVirtualCable
            ? "border-pink-500/30 bg-pink-500/[0.06]"
            : "border-amber-500/35 bg-amber-500/[0.06]"
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border bg-[#141722] ${
                bridgeActive
                  ? "border-emerald-500/45 text-emerald-400"
                  : "border-pink-500/35 text-pink-400"
              }`}
            >
              {bridgeActive ? <Mic size={18} /> : <Music size={18} />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-zinc-100">
                  {lang === "en"
                    ? "Auto-Connect to Discord & Games (Voice Bridge)"
                    : "Konek Otomatis ke Discord & Game (Voice Bridge)"}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                    bridgeActive
                      ? "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                      : hasVirtualCable
                      ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                      : "border-amber-500/45 bg-amber-500/15 text-amber-300"
                  }`}
                >
                  {bridgeActive
                    ? lang === "en"
                      ? "LIVE · Mic + SFX"
                      : "AKTIF · Mic + SFX"
                    : hasVirtualCable
                    ? lang === "en"
                      ? "READY"
                      : "SIAP"
                    : lang === "en"
                    ? "1-CLICK DRIVER SETUP"
                    : "PERLU DRIVER 1-KLIK"}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                {lang === "en"
                  ? "Automatically mixes your Real Mic + Soundboard SFX into Discord & Games without VoiceMeeter. Your voice stays 100% heard with zero echo in your headphones, and your real mic is auto-restored when turned off."
                  : "Otomatis menggabungkan Mic Asli kamu + efek Soundboard ke Discord & Game tanpa VoiceMeeter. Suara mic kamu tetap terdengar 100% tanpa echo di headset, dan mic asli otomatis kembali saat dimatikan."}
              </p>
            </div>
          </div>

          {hasVirtualCable && (
            <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-[#0b0d14] px-3 py-1.5">
              <input
                type="checkbox"
                disabled={togglingBridge}
                checked={Boolean(settings.voice_bridge_enabled)}
                onChange={(e) => handleToggleBridge(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
              <span className="text-[11px] font-semibold text-zinc-100">
                {togglingBridge
                  ? "..."
                  : settings.voice_bridge_enabled
                  ? lang === "en"
                    ? "ON"
                    : "NYALA"
                  : lang === "en"
                  ? "OFF"
                  : "MATI"}
              </span>
            </label>
          )}
        </div>

        {/* 1-Click Official VB-Cable Driver Auto-Installer when no Virtual Cable is installed */}
        {!hasVirtualCable && (
          <div className="mt-3 space-y-2.5 rounded-xl border border-amber-500/30 bg-[#0b0d14] p-3">
            <div className="text-[11px] text-zinc-300">
              {lang === "en"
                ? "Windows requires one lightweight Virtual Mic driver (VB-Cable) so Discord & Games can capture your Soundboard + Mic together. Click below to install it automatically in 1 step — your current speakers will NOT be changed."
                : "Windows membutuhkan 1 driver Virtual Mic ringan (VB-Cable) agar Discord & Game bisa menangkap suara Mic + Soundboard sekaligus. Klik tombol di bawah untuk install otomatis (cukup 1× seumur hidup, speaker kamu tidak akan berubah)."}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAutoInstallVbCable}
                disabled={installingDriver}
                className="flex items-center gap-1.5 rounded-xl bg-amber-500/20 px-3.5 py-2 text-xs font-semibold text-amber-200 ring-1 ring-amber-500/45 hover:bg-amber-500/30 disabled:opacity-50"
              >
                {installingDriver ? (
                  <RefreshCw size={13} className="animate-spin" />
                ) : (
                  <Download size={13} />
                )}
                <span>
                  {installingDriver
                    ? lang === "en"
                      ? "Downloading & Installing VB-Cable..."
                      : "Mengunduh & Memasang VB-Cable..."
                    : lang === "en"
                    ? "Auto-Install Virtual Mic (VB-Cable) — 1 Click"
                    : "Install Otomatis Virtual Mic (VB-Cable) — 1 Klik"}
                </span>
              </button>

              <button
                type="button"
                onClick={refreshStatus}
                disabled={loading || installingDriver}
                className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 text-[11px] text-zinc-300 hover:bg-white/10"
              >
                <RefreshCw size={11} className={loading ? "animate-spin" : ""} />
                <span>{lang === "en" ? "Re-scan Audio" : "Deteksi Ulang"}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  tauriApi
                    .testAction({ type: "open_url", url: "https://vb-audio.com/Cable/" })
                    .catch(() => {})
                }
                className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 text-[11px] text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
              >
                <span>vb-audio.com</span>
                <ExternalLink size={10} />
              </button>
            </div>
            {installNotice && (
              <div className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-200">
                {installNotice}
              </div>
            )}
          </div>
        )}

        {/* Active Live Routing Confirmation + Live Mic Activity Meter */}
        {bridgeActive && (
          <div className="mt-3 space-y-2 rounded-xl border border-emerald-500/30 bg-[#0b0d14] p-3">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 font-semibold text-emerald-300">
                <CheckCircle2 size={13} />
                <span>
                  {status?.default_mic_switched
                    ? lang === "en"
                      ? `Discord (Default) & Games connected → ${status.virtual_capture_name ?? "Virtual Mic"}`
                      : `Discord (Default) & Game tersambung → ${status.virtual_capture_name ?? "Virtual Mic"}`
                    : lang === "en"
                    ? `Active: Select "${status?.virtual_capture_name ?? "CABLE Output"}" as Mic in Discord / Game`
                    : `Aktif: Pilih "${status?.virtual_capture_name ?? "CABLE Output"}" sebagai Mic di Discord / Game`}
                </span>
              </span>
            </div>

            {/* Live Mic Signal Bar */}
            <div className="flex items-center gap-2">
              <span className="shrink-0 font-mono text-[10px] text-zinc-400">
                {lang === "en" ? "MIC LIVE" : "SINYAL MIC"}
              </span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-400 via-sky-400 to-amber-400 transition-all duration-75"
                  style={{ width: `${Math.round(Math.min(1, liveMicLevel * 2.2) * 100)}%` }}
                />
              </div>
              <span className="w-16 truncate text-right text-[10px] text-zinc-400">
                {status?.mic_device_name ?? "Mic"}
              </span>
            </div>
          </div>
        )}

        {status?.last_error && (
          <div className="mt-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-300">
            {status.last_error}
          </div>
        )}
      </div>

      {/* ── VOICE BRIDGE MICROPHONE & AUTO-SWITCH CONTROLS (when Virtual Cable is present) ── */}
      {hasVirtualCable && (
        <div className="space-y-3 rounded-xl border border-white/10 bg-[#0b0d14] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase text-zinc-300">
              <Mic size={13} className="text-emerald-400" />
              <span>
                {lang === "en"
                  ? "Your Real Microphone & Auto-Connect"
                  : "Mikrofon Asli Kamu & Koneksi Otomatis"}
              </span>
            </div>
            <button
              type="button"
              onClick={refreshStatus}
              disabled={loading}
              className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-zinc-300 hover:bg-white/10"
            >
              <RefreshCw size={11} className={loading ? "animate-spin" : ""} />
              {lang === "en" ? "Refresh" : "Segarkan"}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                {lang === "en" ? "Real Microphone (Your Voice)" : "Mikrofon Asli (Suara Kamu)"}
              </label>
              <select
                value={settings.voice_bridge_mic_device ?? ""}
                onChange={(e) =>
                  onUpdate({
                    voice_bridge_mic_device: e.target.value ? e.target.value : null,
                  })
                }
                className="w-full rounded-lg border border-white/10 bg-[#141824] px-2.5 py-1.5 text-xs text-white outline-none focus:border-emerald-500/60"
              >
                <option value="">
                  {lang === "en"
                    ? `Auto (${physicalMics[0]?.name ?? "Default Real Mic"})`
                    : `Otomatis (${physicalMics[0]?.name ?? "Mic Asli Default"})`}
                </option>
                {physicalMics.map((mic) => (
                  <option key={mic.id} value={mic.name}>
                    {mic.name}
                    {mic.is_default ? " (Default)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[10px] font-semibold uppercase text-zinc-400">
                <span>{lang === "en" ? "Voice Mic Gain" : "Volume Suara Mic"}</span>
                <span className="font-mono text-emerald-300">{Math.round(micGain * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.4}
                max={2.0}
                step={0.05}
                value={micGain}
                onChange={(e) => onUpdate({ voice_bridge_mic_gain: Number(e.target.value) })}
                className="mt-1.5 w-full accent-emerald-500"
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2">
            <div className="flex items-start gap-2">
              <Zap size={14} className="mt-0.5 shrink-0 text-amber-300" />
              <div>
                <div className="text-xs font-semibold text-zinc-100">
                  {lang === "en"
                    ? "Auto-set Windows Default Mic (Zero Setup in Discord & Games)"
                    : "Otomatis Atur Default Mic Windows (Langsung Konek ke Discord & Game)"}
                </div>
                <div className="text-[11px] text-zinc-400">
                  {lang === "en"
                    ? "Switches Windows Default Mic to Virtual Mic while ON so Discord ('Default') & all Games work automatically. Restores your original mic when turned OFF or quitting NumDeck."
                    : "Memindahkan Default Mic Windows ke Virtual Mic saat aktif agar Discord ('Default') & semua Game langsung tersambung. Mic asli otomatis kembali saat dimatikan atau keluar NumDeck."}
                </div>
              </div>
            </div>
            <input
              type="checkbox"
              checked={autoDefaultMic}
              onChange={(e) => onUpdate({ voice_bridge_auto_default_mic: e.target.checked })}
              className="mt-0.5 h-4 w-4 shrink-0 accent-emerald-500"
            />
          </label>
        </div>
      )}

      {/* ── LOCAL MONITOR (HEAR SFX ONLY IN YOUR HEADPHONES — ZERO VOICE ECHO) ── */}
      <div className="space-y-3 rounded-xl border border-white/10 bg-[#0b0d14] p-3.5">
        <label className="flex cursor-pointer items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <Headphones size={15} className="mt-0.5 shrink-0 text-sky-400" />
            <div>
              <div className="font-semibold text-zinc-100">
                {lang === "en"
                  ? "Local Monitor (Hear Soundboard SFX in Your Headphones)"
                  : "Local Monitor (Ikut Dengar Efek Soundboard di Headset)"}
              </div>
              <div className="text-[11px] text-zinc-400">
                {lang === "en"
                  ? "Plays only Soundboard SFX to your headphones (never your own mic voice — zero echo!)."
                  : "Hanya memutar efek Soundboard ke headset kamu (tidak memutar suara mic sendiri — bebas gema!)."}
              </div>
            </div>
          </div>
          <input
            type="checkbox"
            checked={settings.monitor_enabled}
            onChange={(e) => onUpdate({ monitor_enabled: e.target.checked })}
            className="h-4 w-4 shrink-0 accent-sky-500"
          />
        </label>

        {settings.monitor_enabled && (
          <div className="grid grid-cols-1 gap-2.5 border-t border-white/10 pt-2.5 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[10px] font-semibold uppercase text-zinc-400">
                {lang === "en" ? "Headphones / Speaker" : "Headset / Speaker Monitor"}
              </label>
              <select
                value={settings.monitor_device ?? ""}
                onChange={(e) =>
                  onUpdate({ monitor_device: e.target.value ? e.target.value : null })
                }
                className="w-full rounded-lg border border-white/10 bg-[#141824] px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500/60"
              >
                <option value="">
                  {lang === "en"
                    ? `Windows Default${defaultOut ? ` (${defaultOut.name})` : ""}`
                    : `Default Windows${defaultOut ? ` (${defaultOut.name})` : ""}`}
                </option>
                {audioDevices
                  .filter((d) => !d.is_virtual)
                  .map((dev) => (
                    <option key={dev.name} value={dev.name}>
                      {dev.name}
                      {dev.is_default ? " (Default)" : ""}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <div className="mb-1 flex justify-between text-[10px] font-semibold uppercase text-zinc-400">
                <span>{lang === "en" ? "Monitor Volume" : "Volume Monitor"}</span>
                <span className="font-mono text-sky-300">
                  {Math.round(settings.monitor_volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.1}
                max={1.5}
                step={0.05}
                value={settings.monitor_volume}
                onChange={(e) => onUpdate({ monitor_volume: Number(e.target.value) })}
                className="mt-1.5 w-full accent-sky-500"
              />
            </div>
          </div>
        )}
      </div>

      {/* ── TEST, STOP & SAFETY RESTORE BAR ── */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTestSoundboard}
            disabled={testingSoundboard}
            className="flex items-center gap-1.5 rounded-xl bg-pink-500/20 px-3.5 py-2 text-xs font-semibold text-pink-200 ring-1 ring-pink-500/40 hover:bg-pink-500/30 disabled:opacity-50"
          >
            <Volume2 size={13} />
            <span>{lang === "en" ? "Play Test Chime" : "Tes Suara Soundboard"}</span>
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

        {hasVirtualCable && (
          <button
            type="button"
            onClick={handleRestoreOriginalMic}
            disabled={restoringMic}
            title={
              lang === "en"
                ? "Immediately restore your original physical microphone as Windows Default"
                : "Kembalikan langsung Default Mic Windows ke mikrofon fisik asli kamu"
            }
            className="flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-2 text-[11px] text-zinc-300 hover:bg-white/10"
          >
            <RotateCcw size={11} className={restoringMic ? "animate-spin" : ""} />
            <span>{lang === "en" ? "Restore Real Mic" : "Pulihkan Mic Asli"}</span>
          </button>
        )}
      </div>

      {/* ── DISCORD, GAMES & OBS AUDIO INPUT/OUTPUT SETUP GUIDE ── */}
      <div className="space-y-2.5 rounded-xl border border-sky-500/30 bg-sky-500/[0.06] p-3.5 text-[11px]">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-200">
          <Info size={14} className="shrink-0 text-sky-400" />
          <span>
            {lang === "en"
              ? "Audio Input & Output Guide (Discord, Games, OBS & Zoom)"
              : "Petunjuk Input & Output Audio (Discord, Game, OBS & Zoom)"}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {/* Discord Card */}
          <div className="space-y-1 rounded-lg border border-white/10 bg-[#0b0d14] p-2.5">
            <div className="font-semibold text-zinc-100">
              {lang === "en" ? "1. Discord (Voice & Video)" : "1. Discord (Suara & Video)"}
            </div>
            <ul className="space-y-1 text-zinc-300">
              <li>
                <span className="font-semibold text-emerald-300">Input Device:</span>{" "}
                {lang === "en" ? (
                  <>
                    <code className="font-mono text-[10px]">Windows Default</code> (automatic) or{" "}
                    <code className="font-mono text-[10px]">CABLE Output (VB-Audio Virtual Cable)</code>
                  </>
                ) : (
                  <>
                    <code className="font-mono text-[10px]">Windows Default</code> (otomatis) atau{" "}
                    <code className="font-mono text-[10px]">CABLE Output (VB-Audio Virtual Cable)</code>
                  </>
                )}
              </li>
              <li>
                <span className="font-semibold text-sky-300">Output Device:</span>{" "}
                {lang === "en"
                  ? "Your normal Headset / Speaker (DO NOT pick VB-Audio Virtual Cable to avoid echo!)."
                  : "Bebas pakai Headset / Speaker biasa kamu (JANGAN pilih VB-Audio Virtual Cable agar tidak echo!)."}
              </li>
              <li className="text-amber-200">
                <span className="font-semibold">
                  {lang === "en" ? "Pro Tip:" : "Tips Penting:"}
                </span>{" "}
                {lang === "en"
                  ? 'Set Noise Suppression (Krisp) to "Standard" or "None" if music/SFX gets cut off by Discord.'
                  : 'Ubah Peredam Kebisingan (Krisp) ke "Standar" atau "Tidak Ada" jika suara efek soundboard terasa kepotong.'}
              </li>
            </ul>
          </div>

          {/* Games, OBS, Zoom Card */}
          <div className="space-y-1 rounded-lg border border-white/10 bg-[#0b0d14] p-2.5">
            <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
              <Gamepad2 size={13} className="text-pink-400" />
              <span>
                {lang === "en"
                  ? "2. Games, OBS Studio, Zoom & Meet"
                  : "2. Game (Valorant/GTA/Roblox), OBS & Zoom"}
              </span>
            </div>
            <ul className="space-y-1 text-zinc-300">
              <li>
                <span className="font-semibold text-emerald-300">
                  {lang === "en" ? "Microphone / Voice Input:" : "Mikrofon / Voice Input:"}
                </span>{" "}
                {lang === "en" ? (
                  <>
                    <code className="font-mono text-[10px]">Default System Device</code> (auto when
                    Voice Bridge is ON) or{" "}
                    <code className="font-mono text-[10px]">CABLE Output (VB-Audio Virtual Cable)</code>
                  </>
                ) : (
                  <>
                    <code className="font-mono text-[10px]">Default System Device</code> (otomatis
                    saat Voice Bridge NYALA) atau{" "}
                    <code className="font-mono text-[10px]">CABLE Output (VB-Audio Virtual Cable)</code>
                  </>
                )}
              </li>
              <li>
                <span className="font-semibold text-sky-300">
                  {lang === "en" ? "Speaker / Output:" : "Speaker / Output:"}
                </span>{" "}
                {lang === "en"
                  ? "Your normal Headset / Speaker."
                  : "Bebas pakai Headset / Speaker biasa kamu."}
              </li>
              <li className="text-zinc-400">
                {lang === "en"
                  ? "In NumDeck Advanced below, keep CABLE Input (VB-Audio Virtual Cable) selected — not CABLE In 16ch."
                  : "Di menu Lanjutan bawah, biarkan memakai CABLE Input (VB-Audio Virtual Cable) — bukan CABLE In 16ch."}
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* ── ADVANCED PRIMARY OUTPUT ROUTING (Collapsible) ── */}
      <details className="rounded-xl border border-white/10 bg-[#0b0d14] px-3.5 py-2.5 text-xs">
        <summary className="flex cursor-pointer items-center justify-between font-semibold text-zinc-300 select-none">
          <span className="flex items-center gap-1.5">
            <ShieldCheck size={13} className="text-sky-400" />
            {lang === "en"
              ? "Advanced: Manual Soundboard Output Device"
              : "Lanjutan: Pilih Output Soundboard Manual"}
          </span>
          <span className="font-mono text-[10px] text-zinc-500">
            {settings.output_device ?? (lang === "en" ? "Auto / Default" : "Otomatis / Default")}
          </span>
        </summary>
        <div className="mt-2.5 space-y-2 border-t border-white/10 pt-2.5">
          <select
            value={settings.output_device ?? ""}
            onChange={(e) =>
              onUpdate({ output_device: e.target.value ? e.target.value : null })
            }
            className="w-full rounded-lg border border-white/10 bg-[#141824] px-3 py-1.5 text-xs text-white outline-none focus:border-pink-500/60"
          >
            <option value="">
              {lang === "en"
                ? `Windows Default Output${defaultOut ? ` (${defaultOut.name})` : ""}`
                : `Output Default Windows${defaultOut ? ` (${defaultOut.name})` : ""}`}
            </option>
            {audioDevices.map((dev) => (
              <option key={dev.name} value={dev.name}>
                {dev.is_virtual ? "★ [Virtual Mic] " : ""}
                {dev.name}
                {dev.is_default ? " (Default)" : ""}
              </option>
            ))}
          </select>

          {virtualOutputs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-zinc-500">
                {lang === "en" ? "Virtual Cables:" : "Virtual Cable:"}
              </span>
              {virtualOutputs.map((vd) => (
                <button
                  key={vd.name}
                  type="button"
                  onClick={() => onUpdate({ output_device: vd.name })}
                  className={`rounded-md border px-2 py-0.5 text-[10px] font-medium transition-colors ${
                    settings.output_device === vd.name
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
      </details>
    </div>
  );
}

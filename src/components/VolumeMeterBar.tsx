import {
  AppWindow,
  Check,
  ChevronDown,
  ChevronUp,
  Mic,
  MicOff,
  RefreshCw,
  SlidersHorizontal,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { tauriApi } from "../lib/tauriApi";
import { useResolvedTheme } from "../lib/themeColors";
import { useDeckStore } from "../store/useDeckStore";
import type { AudioAppSession, Lang } from "../types/deck";

interface VolumeMeterBarProps {
  volume: number;
  muted: boolean;
  micMuted?: boolean;
  audioSessions?: AudioAppSession[];
  selectedAppId?: string | null;
  compact?: boolean;
  interactive?: boolean;
  showMic?: boolean;
  lang: Lang;
}

interface InlineSliderRowProps {
  label: string;
  sublabel?: string;
  iconDataUrl?: string | null;
  isMaster?: boolean;
  isSelected: boolean;
  isPlaying?: boolean;
  volume: number;
  muted: boolean;
  compact: boolean;
  isLight: boolean;
  lang: Lang;
  onSelect: () => void;
  onToggleMute: () => void;
  onChangeVolume: (val: number, force: boolean) => void;
}

function InlineMixerRow({
  label,
  iconDataUrl,
  isMaster = false,
  isSelected,
  isPlaying = false,
  volume,
  muted,
  compact,
  isLight,
  lang,
  onSelect,
  onToggleMute,
  onChangeVolume,
}: InlineSliderRowProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragVol, setDragVol] = useState<number | null>(null);
  const displayVol = dragVol ?? Math.max(0, Math.min(100, volume));
  const fillPct = muted && dragVol === null ? 0 : displayVol;

  const calcFromX = (clientX: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return displayVol;
    return Math.round(Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * 100);
  };

  const handleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const next = calcFromX(e.clientX);
    setDragVol(next);
    onChangeVolume(next, true);
  };

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragVol === null) return;
    const next = calcFromX(e.clientX);
    setDragVol(next);
    onChangeVolume(next, false);
  };

  const handleUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragVol === null) return;
    const finalVal = calcFromX(e.clientX);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    setDragVol(null);
    onChangeVolume(finalVal, true);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 5 : -5;
    const next = Math.max(0, Math.min(100, displayVol + delta));
    onChangeVolume(next, true);
  };

  const VolIcon = muted || displayVol === 0 ? VolumeX : displayVol < 50 ? Volume1 : Volume2;

  return (
    <div
      onWheel={handleWheel}
      className={[
        "rounded-xl border transition-colors",
        compact ? "px-2 py-1.5" : "px-2.5 py-2",
        isSelected
          ? isLight
            ? "border-sky-500/45 bg-sky-500/12"
            : "border-sky-400/45 bg-sky-500/15"
          : isLight
          ? "border-slate-900/10 bg-slate-900/[0.03] hover:bg-slate-900/[0.06]"
          : "border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.06]",
      ].join(" ")}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            onSelect();
          }}
          title={
            lang === "en"
              ? `Select ${label} as active Audio Bar & Overlay button target`
              : `Pilih ${label} sebagai target aktif Bar Audio & tombol Overlay`
          }
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          <span className="relative flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/10">
            {isMaster ? (
              <Volume2 size={13} className="text-sky-400" />
            ) : iconDataUrl ? (
              <img
                src={iconDataUrl}
                alt={label}
                className="h-4 w-4 object-contain"
                draggable={false}
              />
            ) : (
              <AppWindow size={13} className="text-emerald-400" />
            )}
            {isPlaying && (
              <span
                className="absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-[#0f1320] bg-emerald-400"
                title={lang === "en" ? "Playing audio" : "Sedang bersuara"}
              />
            )}
          </span>
          <span
            className={`truncate font-semibold ${compact ? "text-[11px]" : "text-xs"} ${
              isLight ? "text-slate-900" : "text-zinc-100"
            }`}
          >
            {label}
          </span>
          {isSelected && (
            <span
              className={`flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                isLight
                  ? "bg-sky-600/15 text-sky-800"
                  : "bg-sky-400/20 text-sky-200"
              }`}
            >
              <Check size={9} />
              {lang === "en" ? "Active" : "Dipilih"}
            </span>
          )}
        </button>

        <span
          className={`shrink-0 font-mono text-[10px] font-bold tabular-nums ${
            muted && dragVol === null
              ? "text-rose-400"
              : isLight
              ? "text-slate-700"
              : "text-zinc-300"
          }`}
        >
          {muted && dragVol === null ? "MUTE" : `${displayVol}%`}
        </span>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            onToggleMute();
          }}
          title={muted ? "Unmute" : "Mute"}
          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-colors ${
            muted
              ? "bg-rose-500/20 text-rose-400 hover:bg-rose-500/30"
              : isLight
              ? "text-slate-600 hover:bg-slate-900/10 hover:text-slate-900"
              : "text-zinc-300 hover:bg-white/10 hover:text-white"
          }`}
        >
          <VolIcon size={12} />
        </button>

        <div
          ref={trackRef}
          onPointerDown={handleDown}
          onPointerMove={handleMove}
          onPointerUp={handleUp}
          onPointerCancel={handleUp}
          className={`relative h-2 flex-1 cursor-pointer overflow-hidden rounded-full ring-1 ${
            isLight
              ? "bg-slate-900/15 ring-slate-900/10"
              : "bg-slate-950/55 ring-white/10"
          }`}
        >
          <div
            style={{ width: `${fillPct}%` }}
            className={[
              "h-full rounded-full transition-[width] duration-75",
              muted && dragVol === null
                ? "bg-rose-500/80"
                : isMaster
                ? "bg-gradient-to-r from-cyan-400 to-indigo-500"
                : "bg-gradient-to-r from-emerald-400 via-cyan-400 to-sky-500",
            ].join(" ")}
          />
        </div>
      </div>
    </div>
  );
}

export function VolumeMeterBar({
  volume,
  muted,
  micMuted = false,
  audioSessions = [],
  selectedAppId = null,
  compact = false,
  interactive = true,
  showMic = false,
  lang,
}: VolumeMeterBarProps) {
  const themeSetting = useDeckStore((s) => s.snapshot?.config.settings.theme);
  const isLight = useResolvedTheme(themeSetting) === "light";

  const containerRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragVolume, setDragVolume] = useState<number | null>(null);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const lastSentRef = useRef<number>(0);

  const activeSession = selectedAppId
    ? audioSessions.find(
        (s) => s.app_id.toLowerCase() === selectedAppId.toLowerCase()
      ) ?? null
    : null;

  const effectiveVolume = activeSession ? activeSession.volume : volume;
  const effectiveMuted = activeSession ? activeSession.muted : muted;

  // Clear drag preview if target switches externally
  useEffect(() => {
    setDragVolume(null);
  }, [selectedAppId]);

  // Close mixer popover when Overlay becomes locked / non-interactive
  useEffect(() => {
    if (!interactive && mixerOpen) {
      setMixerOpen(false);
    }
  }, [interactive, mixerOpen]);

  // Close mixer popover on outside click
  useEffect(() => {
    if (!mixerOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setMixerOpen(false);
      }
    };
    window.addEventListener("mousedown", onOutside);
    return () => window.removeEventListener("mousedown", onOutside);
  }, [mixerOpen]);

  const displayVol = dragVolume ?? Math.max(0, Math.min(100, effectiveVolume));
  const fillPct = effectiveMuted && dragVolume === null ? 0 : displayVol;

  const computeVolFromClientX = (clientX: number): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return displayVol;
    const ratio = (clientX - rect.left) / rect.width;
    return Math.round(Math.max(0, Math.min(1, ratio)) * 100);
  };

  const commitMasterVolume = (val: number, force = false) => {
    const now = performance.now();
    if (!force && now - lastSentRef.current < 45) return;
    lastSentRef.current = now;
    tauriApi
      .testAction({
        type: "audio_control",
        command: "set_volume",
        step: null,
        value: val,
        target: { kind: "master" },
      })
      .catch(() => {});
  };

  const commitAppVolume = (appId: string, val: number, force = false) => {
    const now = performance.now();
    if (!force && now - lastSentRef.current < 45) return;
    lastSentRef.current = now;
    tauriApi.setAppAudioVolume(appId, val).catch(() => {});
  };

  const commitActiveVolume = (val: number, force = false) => {
    if (activeSession) {
      commitAppVolume(activeSession.app_id, val, force);
    } else {
      commitMasterVolume(val, force);
    }
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!interactive || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const next = computeVolFromClientX(e.clientX);
    setDragVolume(next);
    commitActiveVolume(next, true);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragVolume === null || !interactive) return;
    const next = computeVolFromClientX(e.clientX);
    setDragVolume(next);
    commitActiveVolume(next, false);
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragVolume === null) return;
    const finalVal = computeVolFromClientX(e.clientX);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setDragVolume(null);
    commitActiveVolume(finalVal, true);
  };

  const handleBarWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!interactive) return;
    e.preventDefault();
    e.stopPropagation();
    const delta = e.deltaY < 0 ? 4 : -4;
    const next = Math.max(0, Math.min(100, displayVol + delta));
    commitActiveVolume(next, true);
  };

  const toggleActiveMute = (e: React.MouseEvent) => {
    if (!interactive || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (activeSession) {
      tauriApi.toggleAppAudioMute(activeSession.app_id).catch(() => {});
    } else {
      tauriApi
        .testAction({
          type: "audio_control",
          command: "toggle_speaker_mute",
          step: null,
          value: null,
          target: { kind: "master" },
        })
        .catch(() => {});
    }
  };

  const toggleMicMute = (e: React.MouseEvent) => {
    if (!interactive || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    tauriApi
      .testAction({
        type: "audio_control",
        command: "toggle_mic_mute",
        step: null,
        value: null,
        target: { kind: "master" },
      })
      .catch(() => {});
  };

  const refreshSessions = async () => {
    setRefreshing(true);
    try {
      await tauriApi.listAudioSessions();
    } catch {
      // Ignore
    } finally {
      setRefreshing(false);
    }
  };

  const toggleMixer = (e: React.MouseEvent) => {
    if (!interactive || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const next = !mixerOpen;
    setMixerOpen(next);
    if (next) {
      void refreshSessions();
    }
  };

  const selectTarget = (appId: string | null) => {
    tauriApi.setSelectedAudioApp(appId).catch(() => {});
  };

  const SpeakerIcon =
    effectiveMuted || displayVol === 0
      ? VolumeX
      : displayVol < 50
      ? Volume1
      : Volume2;

  return (
    <div
      ref={containerRef}
      className={`relative ${compact ? "w-full" : "w-full max-w-[424px]"}`}
    >
      <div
        onWheel={handleBarWheel}
        className={[
          "flex items-center gap-1.5 rounded-xl border transition-colors",
          activeSession
            ? "border-emerald-400/35 bg-emerald-500/[0.08]"
            : "border-white/10 bg-white/[0.06]",
          compact ? "px-2 py-1" : "px-3 py-1.5",
        ].join(" ")}
      >
        {/* Target Icon & Mute Toggle (Real App Icon when an App is selected, Speaker icon for Master) */}
        <button
          type="button"
          onMouseDown={toggleActiveMute}
          title={
            activeSession
              ? effectiveMuted
                ? lang === "en"
                  ? `Unmute ${activeSession.display_name}`
                  : `Aktifkan Suara ${activeSession.display_name}`
                : lang === "en"
                ? `Mute ${activeSession.display_name}`
                : `Bisukan ${activeSession.display_name}`
              : effectiveMuted
              ? lang === "en"
                ? "Unmute Master Speaker"
                : "Aktifkan Suara Speaker Utama"
              : lang === "en"
              ? "Mute Master Speaker"
              : "Bisukan Speaker Utama"
          }
          className={`relative flex shrink-0 items-center justify-center rounded-md p-0.5 transition-colors ${
            interactive ? "cursor-pointer hover:bg-white/10" : "pointer-events-none"
          } ${effectiveMuted ? "text-rose-400" : "text-sky-300"}`}
        >
          {activeSession ? (
            <span className="relative flex items-center justify-center">
              {activeSession.icon_data_url ? (
                <img
                  src={activeSession.icon_data_url}
                  alt={activeSession.display_name}
                  className={`${compact ? "h-4 w-4" : "h-[18px] w-[18px]"} rounded-sm object-contain ${
                    effectiveMuted ? "opacity-45 grayscale" : ""
                  }`}
                  draggable={false}
                />
              ) : (
                <AppWindow
                  size={compact ? 14 : 16}
                  className={effectiveMuted ? "text-rose-400" : "text-emerald-400"}
                />
              )}
              {effectiveMuted && (
                <span className="absolute -bottom-1 -right-1 flex h-3 w-3 items-center justify-center rounded-full bg-rose-500 text-white">
                  <VolumeX size={8} />
                </span>
              )}
            </span>
          ) : (
            <SpeakerIcon size={compact ? 13 : 15} />
          )}
        </button>

        {/* Active App Name Pill + 1-click return to Master */}
        {activeSession && (
          <div className="flex shrink-0 items-center gap-0.5 rounded-md bg-emerald-500/15 px-1.5 py-0.5">
            <span
              onMouseDown={interactive ? toggleMixer : undefined}
              title={
                lang === "en"
                  ? `Controlling ${activeSession.display_name} — click to switch app`
                  : `Mengatur suara ${activeSession.display_name} — klik untuk ganti aplikasi`
              }
              className={`truncate font-semibold text-emerald-300 ${
                interactive ? "cursor-pointer" : ""
              } ${compact ? "max-w-[56px] text-[9px]" : "max-w-[82px] text-[10px]"}`}
            >
              {activeSession.display_name}
            </span>
            {interactive && (
              <button
                type="button"
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  selectTarget(null);
                }}
                title={
                  lang === "en"
                    ? "Return to Master Volume"
                    : "Kembali ke Volume Utama (Master)"
                }
                className="flex h-3.5 w-3.5 items-center justify-center rounded text-emerald-200/80 hover:bg-white/15 hover:text-white"
              >
                <X size={9} />
              </button>
            )}
          </div>
        )}

        {/* Interactive Volume Level Bar */}
        <div
          ref={trackRef}
          onPointerDown={handleTrackPointerDown}
          onPointerMove={handleTrackPointerMove}
          onPointerUp={handleTrackPointerUp}
          onPointerCancel={handleTrackPointerUp}
          title={
            activeSession
              ? `${activeSession.display_name}: ${displayVol}% (${
                  lang === "en" ? "click, drag, or scroll" : "klik, geser, atau scroll"
                })`
              : interactive
              ? lang === "en"
                ? `Master Volume: ${displayVol}% (click, drag, or scroll)`
                : `Volume Utama: ${displayVol}% (klik, geser, atau scroll)`
              : `Volume: ${displayVol}%`
          }
          className={[
            "relative flex-1 overflow-hidden rounded-full bg-slate-900/35 ring-1 ring-white/10",
            compact ? "h-2" : "h-2.5",
            interactive ? "cursor-pointer" : "pointer-events-none",
          ].join(" ")}
        >
          {/* Subtle 20% tick markers */}
          <div className="pointer-events-none absolute inset-0 flex justify-between px-[20%]">
            <span className="h-full w-px bg-white/15" />
            <span className="h-full w-px bg-white/15" />
            <span className="h-full w-px bg-white/15" />
          </div>

          {/* Active Volume Fill */}
          <div
            style={{ width: `${fillPct}%` }}
            className={[
              "h-full rounded-full transition-[width] duration-100",
              effectiveMuted && dragVolume === null
                ? "bg-rose-500/80"
                : activeSession
                ? "bg-gradient-to-r from-emerald-400 via-cyan-400 to-sky-500 shadow-[0_0_10px_rgba(16,185,129,0.5)]"
                : displayVol >= 80
                ? "bg-gradient-to-r from-sky-400 via-indigo-400 to-amber-400 shadow-[0_0_10px_rgba(56,189,248,0.55)]"
                : "bg-gradient-to-r from-cyan-400 to-indigo-500 shadow-[0_0_10px_rgba(56,189,248,0.5)]",
            ].join(" ")}
          />
        </div>

        {/* Numeric % or MUTE badge */}
        <span
          className={`shrink-0 text-right font-mono font-bold tabular-nums ${
            compact ? "w-7 text-[10px]" : "w-9 text-[11px]"
          } ${effectiveMuted ? "text-rose-400" : "text-zinc-200"}`}
        >
          {effectiveMuted && dragVolume === null ? "MUTE" : `${displayVol}%`}
        </span>

        {/* App Volume Mixer Dropdown Toggle Button */}
        {interactive && (
          <button
            type="button"
            onMouseDown={toggleMixer}
            title={
              lang === "en"
                ? `Per-App Audio Mixer (${audioSessions.length} active apps)`
                : `Audio Mixer per Aplikasi (${audioSessions.length} aplikasi aktif)`
            }
            className={`flex shrink-0 items-center gap-0.5 rounded-lg border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
              mixerOpen || activeSession
                ? "border-sky-400/45 bg-sky-500/20 text-sky-200 hover:bg-sky-500/30"
                : "border-white/10 bg-white/5 text-zinc-300 hover:border-white/20 hover:bg-white/10 hover:text-white"
            }`}
          >
            <SlidersHorizontal size={compact ? 10 : 11} />
            {audioSessions.length > 0 && (
              <span className="font-mono text-[9px] tabular-nums">
                {audioSessions.length}
              </span>
            )}
            {mixerOpen ? <ChevronUp size={10} /> : <ChevronDown size={10} />}
          </button>
        )}

        {/* Optional live Mic Mute Pill in Studio */}
        {showMic && (
          <>
            <span className="h-4 w-px bg-white/10" />
            <button
              type="button"
              onMouseDown={toggleMicMute}
              title={
                micMuted
                  ? lang === "en"
                    ? "Unmute Microphone"
                    : "Aktifkan Mikrofon"
                  : lang === "en"
                  ? "Mute Microphone"
                  : "Bisukan Mikrofon"
              }
              className={`flex shrink-0 items-center gap-1 rounded-lg border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                micMuted
                  ? "border-rose-500/40 bg-rose-500/15 text-rose-300 hover:bg-rose-500/25"
                  : "border-emerald-500/35 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
              }`}
            >
              {micMuted ? <MicOff size={11} /> : <Mic size={11} />}
              <span>{micMuted ? "MIC OFF" : "MIC ON"}</span>
            </button>
          </>
        )}
      </div>

      {/* Expandable Per-App Audio Mixer Popover (works identically in Studio & Overlay HUD) */}
      {mixerOpen && interactive && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            background: isLight
              ? "linear-gradient(155deg, rgba(255, 255, 255, 0.96) 0%, rgba(238, 246, 255, 0.94) 100%)"
              : "linear-gradient(155deg, rgba(16, 20, 34, 0.97) 0%, rgba(11, 14, 24, 0.97) 100%)",
          }}
          className={`absolute left-0 right-0 top-full z-50 mt-1.5 rounded-2xl border p-2.5 shadow-2xl backdrop-blur-2xl ${
            isLight
              ? "border-slate-900/15 shadow-[0_18px_40px_rgba(15,23,42,0.18)]"
              : "border-white/15 shadow-[0_18px_45px_rgba(0,0,0,0.72)]"
          }`}
        >
          {/* Mixer Header */}
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div
                className={`flex items-center gap-1.5 font-bold ${
                  compact ? "text-[11px]" : "text-xs"
                } ${isLight ? "text-slate-900" : "text-white"}`}
              >
                <SlidersHorizontal size={12} className="text-sky-400" />
                <span>{lang === "en" ? "App Volume Mixer" : "Audio Mixer Aplikasi"}</span>
              </div>
              {!compact && (
                <p
                  className={`text-[10px] ${
                    isLight ? "text-slate-500" : "text-zinc-400"
                  }`}
                >
                  {lang === "en"
                    ? "Click an app to pin its icon to the Audio Bar & Overlay volume keys"
                    : "Klik aplikasi untuk pasang ikonnya di Bar Audio & kontrol lewat tombol Overlay"}
                </p>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  void refreshSessions();
                }}
                title={lang === "en" ? "Refresh audio apps" : "Segarkan daftar aplikasi"}
                className={`flex h-6 w-6 items-center justify-center rounded-lg transition-colors ${
                  isLight
                    ? "text-slate-600 hover:bg-slate-900/10 hover:text-slate-900"
                    : "text-zinc-400 hover:bg-white/10 hover:text-white"
                }`}
              >
                <RefreshCw size={11} className={refreshing ? "animate-spin" : ""} />
              </button>
              <button
                type="button"
                onMouseDown={(e) => {
                  if (e.button !== 0) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setMixerOpen(false);
                }}
                title={lang === "en" ? "Close Mixer" : "Tutup Mixer"}
                className={`flex h-6 w-6 items-center justify-center rounded-lg transition-colors ${
                  isLight
                    ? "text-slate-600 hover:bg-rose-500/15 hover:text-rose-700"
                    : "text-zinc-400 hover:bg-rose-500/20 hover:text-rose-200"
                }`}
              >
                <X size={12} />
              </button>
            </div>
          </div>

          <div
            className={`space-y-1.5 overflow-y-auto pr-0.5 ${
              compact ? "max-h-[215px]" : "max-h-[280px]"
            }`}
          >
            {/* Master Output Row */}
            <InlineMixerRow
              label={lang === "en" ? "Master Speaker (All)" : "Speaker Utama (Master)"}
              isMaster
              isSelected={!activeSession}
              volume={volume}
              muted={muted}
              compact={compact}
              isLight={isLight}
              lang={lang}
              onSelect={() => selectTarget(null)}
              onToggleMute={() =>
                tauriApi
                  .testAction({
                    type: "audio_control",
                    command: "toggle_speaker_mute",
                    step: null,
                    value: null,
                    target: { kind: "master" },
                  })
                  .catch(() => {})
              }
              onChangeVolume={(val, force) => commitMasterVolume(val, force)}
            />

            {/* Per-App Section Label */}
            <div className="flex items-center justify-between pt-1">
              <span
                className={`text-[9px] font-bold uppercase tracking-wider ${
                  isLight ? "text-slate-500" : "text-zinc-400"
                }`}
              >
                {lang === "en"
                  ? `Active Apps (${audioSessions.length})`
                  : `Aplikasi Bersuara (${audioSessions.length})`}
              </span>
              {activeSession && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    if (e.button !== 0) return;
                    e.preventDefault();
                    e.stopPropagation();
                    selectTarget(null);
                  }}
                  className="text-[9px] font-semibold text-sky-400 hover:underline"
                >
                  {lang === "en" ? "Reset to Master" : "Kembali ke Master"}
                </button>
              )}
            </div>

            {audioSessions.length === 0 ? (
              <div
                className={`rounded-xl border border-dashed px-3 py-3 text-center text-[11px] ${
                  isLight
                    ? "border-slate-900/15 bg-slate-900/[0.02] text-slate-500"
                    : "border-white/10 bg-white/[0.02] text-zinc-400"
                }`}
              >
                {lang === "en"
                  ? "No active audio apps detected yet. Play audio in Spotify, Chrome, Discord, or a game."
                  : "Belum ada aplikasi yang mengeluarkan suara. Putar audio di Spotify, Chrome, Discord, atau game."}
              </div>
            ) : (
              audioSessions.map((session) => (
                <InlineMixerRow
                  key={session.app_id}
                  label={session.display_name}
                  iconDataUrl={session.icon_data_url}
                  isSelected={
                    Boolean(activeSession) &&
                    activeSession?.app_id.toLowerCase() === session.app_id.toLowerCase()
                  }
                  isPlaying={session.active}
                  volume={session.volume}
                  muted={session.muted}
                  compact={compact}
                  isLight={isLight}
                  lang={lang}
                  onSelect={() => selectTarget(session.app_id)}
                  onToggleMute={() =>
                    tauriApi.toggleAppAudioMute(session.app_id).catch(() => {})
                  }
                  onChangeVolume={(val, force) =>
                    commitAppVolume(session.app_id, val, force)
                  }
                />
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}

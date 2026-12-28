import {
  AppWindow,
  ArrowLeft,
  Mic,
  MicOff,
  Pin,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { NowPlayingBar } from "../components/NowPlayingBar";
import type { AudioAppSession, MediaCommand, NowPlayingInfo } from "../types/deck";

interface MobileFaderMixerProps {
  masterVolume: number;
  masterMuted: boolean;
  micMuted: boolean;
  sessions: AudioAppSession[];
  selectedAudioApp: string | null;
  nowPlaying: NowPlayingInfo | null;
  landscape: boolean;
  isLight: boolean;
  isIdLang: boolean;
  onSetVolume: (appId: string | null, volume: number) => void;
  onToggleMute: (appId: string | null) => void;
  onToggleMicMute: () => void;
  onSelectAudioApp: (appId: string | null) => void;
  onMediaCommand: (cmd: MediaCommand) => void;
  onClose: () => void;
}

interface VerticalFaderChannelProps {
  title: string;
  subtitle?: string;
  volume: number;
  muted: boolean;
  active?: boolean;
  pinned?: boolean;
  accent: string;
  isLight: boolean;
  icon: React.ReactNode;
  onChangeVolume: (vol: number) => void;
  onToggleMute: () => void;
  onPin?: () => void;
}

function VerticalFaderChannel({
  title,
  subtitle,
  volume,
  muted,
  active,
  pinned,
  accent,
  isLight,
  icon,
  onChangeVolume,
  onToggleMute,
  onPin,
}: VerticalFaderChannelProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const lastSentRef = useRef<number>(0);
  const [localVol, setLocalVol] = useState<number>(volume);

  useEffect(() => {
    if (!draggingRef.current) {
      setLocalVol(volume);
    }
  }, [volume]);

  const computeVolFromClientY = useCallback((clientY: number): number => {
    const el = trackRef.current;
    if (!el) return volume;
    const rect = el.getBoundingClientRect();
    const ratio = 1 - (clientY - rect.top) / Math.max(1, rect.height);
    return Math.max(0, Math.min(100, Math.round(ratio * 100)));
  }, [volume]);

  const emitThrottled = useCallback(
    (v: number, force = false) => {
      const now = Date.now();
      if (force || now - lastSentRef.current >= 45) {
        lastSentRef.current = now;
        onChangeVolume(v);
      }
    },
    [onChangeVolume]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    draggingRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const v = computeVolFromClientY(e.clientY);
    setLocalVol(v);
    emitThrottled(v, true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    e.preventDefault();
    const v = computeVolFromClientY(e.clientY);
    setLocalVol(v);
    emitThrottled(v, false);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const v = computeVolFromClientY(e.clientY);
    setLocalVol(v);
    emitThrottled(v, true);
  };

  const displayVol = muted ? 0 : localVol;

  return (
    <div
      className={`flex h-full w-[86px] shrink-0 flex-col items-center justify-between rounded-2xl border p-2 select-none sm:w-[94px] ${
        pinned
          ? "border-sky-400/55 bg-sky-500/10"
          : isLight
          ? "border-white/80 bg-white/75 shadow-sm"
          : "border-white/10 bg-[#121622]"
      }`}
    >
      {/* Channel Header: App Icon + Name */}
      <div className="flex w-full flex-col items-center gap-1">
        <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0b0d14]">
          {icon}
          {active && !muted && (
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#121622]" />
          )}
        </div>
        <div
          className="w-full truncate text-center text-[11px] font-bold leading-tight text-zinc-100"
          title={title}
        >
          {title}
        </div>
        {subtitle && (
          <div className="text-[9px] font-mono text-zinc-500">{subtitle}</div>
        )}
      </div>

      {/* Live Numeric % Readout */}
      <div
        className={`my-1 font-mono text-xs font-extrabold ${
          muted ? "text-rose-400" : "text-sky-300"
        }`}
      >
        {muted ? "MUTE" : `${localVol}%`}
      </div>

      {/* Tactile Vertical Touch Fader Track (GoXLR / Stream Deck+ style) */}
      <div
        ref={trackRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{ touchAction: "none" }}
        className="relative my-1 flex w-11 flex-1 min-h-[120px] cursor-ns-resize items-center justify-center"
      >
        {/* Subtle scale tick marks */}
        <div className="pointer-events-none absolute inset-y-2 left-0 flex flex-col justify-between opacity-30">
          {[0, 1, 2, 3, 4].map((t) => (
            <span key={t} className="h-px w-1.5 bg-zinc-400" />
          ))}
        </div>
        <div className="pointer-events-none absolute inset-y-2 right-0 flex flex-col justify-between opacity-30">
          {[0, 1, 2, 3, 4].map((t) => (
            <span key={t} className="h-px w-1.5 bg-zinc-400" />
          ))}
        </div>

        {/* Center Recessed Rail */}
        <div className="relative h-full w-3 overflow-hidden rounded-full border border-white/10 bg-[#0b0d14]">
          <div
            className="absolute bottom-0 left-0 right-0 rounded-full transition-[height] duration-75"
            style={{
              height: `${displayVol}%`,
              background: muted
                ? "#f43f5e"
                : `linear-gradient(to top, ${accent}99, ${accent})`,
            }}
          />
        </div>

        {/* Tactile Fader Cap / Thumb Handle */}
        <div
          className={`pointer-events-none absolute left-1/2 h-5 w-8 -translate-x-1/2 translate-y-1/2 rounded-lg border shadow-lg transition-[bottom] duration-75 ${
            isLight
              ? "border-slate-300 bg-white"
              : "border-white/25 bg-[#1e2538]"
          }`}
          style={{ bottom: `${Math.max(4, Math.min(96, localVol))}%` }}
        >
          <div
            className="mx-auto mt-[8px] h-[2px] w-4 rounded-full"
            style={{ backgroundColor: muted ? "#f43f5e" : accent }}
          />
        </div>
      </div>

      {/* Bottom Tactile Mute + Pin Buttons */}
      <div className="mt-1.5 flex w-full items-center gap-1">
        <button
          type="button"
          onClick={onToggleMute}
          className={`flex flex-1 items-center justify-center gap-1 rounded-xl border py-2 text-[10px] font-bold transition-all active:scale-95 ${
            muted
              ? "border-rose-500/60 bg-rose-500/20 text-rose-300"
              : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
          }`}
        >
          {muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
        </button>

        {onPin && (
          <button
            type="button"
            onClick={onPin}
            title="Pin to Audio Bar & Vol keys"
            className={`flex h-[31px] w-7 shrink-0 items-center justify-center rounded-xl border transition-all active:scale-95 ${
              pinned
                ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                : "border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Pin size={11} />
          </button>
        )}
      </div>
    </div>
  );
}

export function MobileFaderMixer({
  masterVolume,
  masterMuted,
  micMuted,
  sessions,
  selectedAudioApp,
  nowPlaying,
  landscape,
  isLight,
  isIdLang,
  onSetVolume,
  onToggleMute,
  onToggleMicMute,
  onSelectAudioApp,
  onMediaCommand,
  onClose,
}: MobileFaderMixerProps) {
  return (
    <div className="flex h-full w-full flex-col gap-2 overflow-hidden p-2.5">
      {/* Mixer Console Sub-Header (with inline Now Playing Deck in Landscape!) */}
      <div className="flex shrink-0 items-center justify-between gap-2 px-0.5">
        <div className="flex shrink-0 items-center gap-1.5">
          <SlidersHorizontal size={14} className="text-sky-400" />
          <span className="text-xs font-bold tracking-tight text-zinc-100">
            {landscape ? (
              <>
                <span className="md:hidden">{isIdLang ? "Mixer" : "Mixer"}</span>
                <span className="hidden md:inline">
                  {isIdLang ? "Konsol Audio Fader" : "Audio Fader Console"}
                </span>
              </>
            ) : isIdLang ? (
              "Konsol Audio Fader"
            ) : (
              "Audio Fader Console"
            )}
          </span>
          <span className="rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
            {sessions.length + 2} ch
          </span>
        </div>

        {landscape && (
          <NowPlayingBar
            nowPlaying={nowPlaying}
            variant="console_inline"
            isIdLang={isIdLang}
            onMediaCommand={onMediaCommand}
          />
        )}

        <button
          type="button"
          onClick={onClose}
          className="flex shrink-0 items-center gap-1 rounded-xl border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 active:scale-95"
        >
          <ArrowLeft size={12} />
          <span>{isIdLang ? "Kembali ke Deck" : "Back to Deck"}</span>
        </button>
      </div>

      {/* Dedicated Now Playing Media Console Card in Portrait Mode */}
      {!landscape && (
        <NowPlayingBar
          nowPlaying={nowPlaying}
          variant="console"
          isIdLang={isIdLang}
          onMediaCommand={onMediaCommand}
        />
      )}

      {/* Horizontally Scrollable Vertical Channel Strip */}
      <div className="flex min-h-0 flex-1 gap-2.5 overflow-x-auto overflow-y-hidden pb-1">
        {/* Channel 1: Windows Master Speaker */}
        <VerticalFaderChannel
          title="Master"
          subtitle="MAIN"
          volume={masterVolume}
          muted={masterMuted}
          pinned={!selectedAudioApp}
          accent="#38bdf8"
          isLight={isLight}
          icon={
            masterMuted ? (
              <VolumeX size={18} className="text-rose-400" />
            ) : (
              <Volume2 size={18} className="text-sky-400" />
            )
          }
          onChangeVolume={(v) => onSetVolume(null, v)}
          onToggleMute={() => onToggleMute(null)}
          onPin={() => onSelectAudioApp(null)}
        />

        {/* Channel 2: Windows Microphone Tactile Pad */}
        <div
          className={`flex h-full w-[84px] shrink-0 flex-col items-center justify-between rounded-2xl border p-2 select-none sm:w-[90px] ${
            micMuted
              ? "border-rose-500/55 bg-rose-500/10"
              : isLight
              ? "border-white/80 bg-white/75 shadow-sm"
              : "border-white/10 bg-[#121622]"
          }`}
        >
          <div className="flex w-full flex-col items-center gap-1">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-[#0b0d14]">
              {micMuted ? (
                <MicOff size={18} className="text-rose-400" />
              ) : (
                <Mic size={18} className="text-emerald-400" />
              )}
            </div>
            <div className="text-[11px] font-bold text-zinc-100">Mic</div>
            <div className="font-mono text-[9px] text-zinc-500">INPUT</div>
          </div>

          <button
            type="button"
            onClick={onToggleMicMute}
            className={`my-2 flex w-full flex-1 flex-col items-center justify-center gap-2 rounded-2xl border px-2 font-mono text-[11px] font-extrabold transition-all active:scale-95 ${
              micMuted
                ? "border-rose-500/60 bg-rose-500/20 text-rose-300 shadow-[0_0_16px_rgba(244,63,94,0.25)]"
                : "border-emerald-500/50 bg-emerald-500/15 text-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.2)]"
            }`}
          >
            {micMuted ? <MicOff size={24} /> : <Mic size={24} />}
            <span>{micMuted ? "MUTED" : "LIVE"}</span>
          </button>

          <div className="text-center text-[9px] text-zinc-400">
            {isIdLang ? "Ketuk Mute" : "Tap Mute"}
          </div>
        </div>

        {/* Per-App Channels (Spotify, Discord, Chrome, OBS, Games, etc.) */}
        {sessions.map((sess) => {
          const isPinned =
            selectedAudioApp?.toLowerCase() === sess.app_id.toLowerCase();
          return (
            <VerticalFaderChannel
              key={sess.app_id}
              title={sess.display_name}
              subtitle={sess.active ? "PLAY" : "APP"}
              volume={sess.volume}
              muted={sess.muted}
              active={sess.active}
              pinned={isPinned}
              accent="#34d399"
              isLight={isLight}
              icon={
                sess.icon_data_url ? (
                  <img
                    src={sess.icon_data_url}
                    alt={sess.display_name}
                    className={`h-5 w-5 rounded-sm object-contain ${
                      sess.muted ? "opacity-50 grayscale" : ""
                    }`}
                    draggable={false}
                  />
                ) : (
                  <AppWindow size={17} className="text-emerald-400" />
                )
              }
              onChangeVolume={(v) => onSetVolume(sess.app_id, v)}
              onToggleMute={() => onToggleMute(sess.app_id)}
              onPin={() => onSelectAudioApp(isPinned ? null : sess.app_id)}
            />
          );
        })}

        {sessions.length === 0 && (
          <div className="flex min-w-[125px] flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 px-2.5 py-3 text-center text-[11px] leading-snug text-zinc-400">
            <AppWindow size={20} className="mb-1.5 text-zinc-500" />
            <span>
              {isIdLang
                ? "Putar audio di Spotify, Discord, Chrome, atau Game untuk melihat fader per-aplikasi."
                : "Play audio in Spotify, Discord, Chrome, or a Game to see per-app faders here."}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

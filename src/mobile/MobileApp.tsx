import {
  ChevronDown,
  ChevronUp,
  CornerUpLeft,
  Keyboard,
  KeyboardOff,
  KeyRound,
  LogOut,
  Maximize,
  MicOff,
  Minimize,
  Moon,
  Power,
  SlidersHorizontal,
  Smartphone,
  Sun,
  VolumeX,
  Wifi,
  WifiOff,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KeyIconView } from "../components/KeyIconView";
import { NowPlayingBar } from "../components/NowPlayingBar";
import { NumDeckLogo } from "../components/NumDeckLogo";
import { ObsIcon } from "../components/ObsIcon";
import { MobileFaderMixer } from "./MobileFaderMixer";
import {
  formatPairingToken,
  getInitialMobileToken,
  normalizePairingToken,
  saveMobileToken,
} from "../lib/mobileAuth";
import {
  getSlotTriggerCap,
  isNumLockSlotFree,
  NUMPAD_LAYOUT,
} from "../lib/numpadLayout";
import { formatDurationCompact } from "../lib/obsStatus";
import { toLightSafeColor } from "../lib/themeColors";
import type {
  AudioAppSession,
  FrontendStateSnapshot,
  KeyBinding,
  NumpadKey,
  ObsLiveStatus,
  ToastEvent,
} from "../types/deck";

type ConnState = "connecting" | "connected" | "unauthorized" | "offline";

const LANDSCAPE_KEY_ORDER: NumpadKey[] = [
  "NumLock",
  "Divide",
  "Multiply",
  "Subtract",
  "Add",
  "Enter",
  "Num7",
  "Num8",
  "Num9",
  "Num4",
  "Num5",
  "Num6",
  "Num1",
  "Num2",
  "Num3",
  "Num0",
  "Decimal",
];

function vibrateTap(ms = 12) {
  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate(ms);
    }
  } catch {
    // iOS Safari does not support navigator.vibrate
  }
}

interface MobileTileProps {
  keyId: NumpadKey;
  capLabel: string;
  binding?: KeyBinding;
  isNumLockReserved: boolean;
  isAutoBack: boolean;
  isPressed: boolean;
  pulseSeq: number;
  isLight: boolean;
  deckActive: boolean;
  numlockOn: boolean;
  micMuted: boolean;
  speakerMuted: boolean;
  speakerVolume: number;
  audioSessions: AudioAppSession[];
  selectedAudioApp: string | null;
  obsStatus?: ObsLiveStatus;
  landscape: boolean;
  gridStyle?: React.CSSProperties;
  onSingleTap: () => void;
  onPressStart: () => void;
  onPressEnd: () => void;
}

function MobileTouchTile({
  capLabel,
  binding,
  isNumLockReserved,
  isAutoBack,
  isPressed,
  pulseSeq,
  isLight,
  deckActive,
  numlockOn,
  micMuted,
  speakerMuted,
  speakerVolume,
  audioSessions,
  selectedAudioApp,
  obsStatus,
  landscape,
  gridStyle,
  onSingleTap,
  onPressStart,
  onPressEnd,
}: MobileTileProps) {
  const gestureRef = useRef<{
    x: number;
    y: number;
    moved: boolean;
    startedHold: boolean;
    holdTimer: number | null;
  } | null>(null);
  const audioAction = binding?.action.type === "audio_control" ? binding.action : null;
  const audioTarget = audioAction?.target ?? { kind: "mixer_active" as const };
  const selectedMixerSession = selectedAudioApp
    ? audioSessions.find((s) => s.app_id.toLowerCase() === selectedAudioApp.toLowerCase()) ?? null
    : null;
  const specificAudioSession =
    audioTarget.kind === "specific_app" && audioTarget.app_id
      ? audioSessions.find((s) => s.app_id.toLowerCase() === audioTarget.app_id.toLowerCase()) ?? null
      : null;

  const isMicMuteAction = audioAction?.command === "toggle_mic_mute";
  const isCycleMixerAction = audioAction?.command === "cycle_mixer_target";
  const isSelectMixerAction = audioAction?.command === "select_mixer_target";
  const isSpeakerMuteAction = audioAction?.command === "toggle_speaker_mute";
  const isOutputAudioAction =
    audioAction !== null &&
    (audioAction.command === "volume_up" ||
      audioAction.command === "volume_down" ||
      audioAction.command === "set_volume" ||
      audioAction.command === "toggle_speaker_mute");

  const effectiveAudioSession = isCycleMixerAction
    ? selectedMixerSession
    : isOutputAudioAction || isSelectMixerAction
    ? audioTarget.kind === "mixer_active"
      ? selectedMixerSession
      : audioTarget.kind === "specific_app"
      ? specificAudioSession
      : null
    : null;

  const effectiveOutputMuted = effectiveAudioSession ? effectiveAudioSession.muted : speakerMuted;
  const isLatchedMute =
    (isMicMuteAction && micMuted) || (isSpeakerMuteAction && effectiveOutputMuted);

  // OBS live visual states
  const obsAction = binding?.action.type === "obs_action" ? binding.action.command : null;
  const obsConnected = Boolean(obsStatus?.connected);
  let obsBadgeText: string | null = null;
  let obsBadgeTone: "red" | "amber" | "emerald" | "cyan" | "zinc" = "emerald";
  let obsStateActive = false;
  let obsStateDanger = false;
  let obsStatePaused = false;
  let obsStateDimmed = false;
  let obsPulseDot = false;
  let obsDynamicLabel: string | null = null;

  if (obsAction && obsConnected && obsStatus) {
    switch (obsAction.op) {
      case "toggle_record":
      case "start_record":
      case "stop_record":
        if (obsStatus.recording && obsStatus.recording_paused) {
          obsStatePaused = true;
          obsBadgeText = "PAUSE";
          obsBadgeTone = "amber";
          obsDynamicLabel = formatDurationCompact(obsStatus.record_seconds);
        } else if (obsStatus.recording) {
          obsStateDanger = true;
          obsPulseDot = true;
          obsBadgeText = "REC";
          obsBadgeTone = "red";
          obsDynamicLabel = formatDurationCompact(obsStatus.record_seconds);
        }
        break;
      case "toggle_record_pause":
        if (obsStatus.recording_paused) {
          obsStatePaused = true;
          obsBadgeText = "PAUSED";
          obsBadgeTone = "amber";
          obsDynamicLabel = formatDurationCompact(obsStatus.record_seconds);
        } else if (obsStatus.recording) {
          obsBadgeText = formatDurationCompact(obsStatus.record_seconds);
          obsBadgeTone = "red";
        }
        break;
      case "toggle_stream":
      case "start_stream":
      case "stop_stream":
        if (obsStatus.streaming) {
          obsStateDanger = true;
          obsPulseDot = true;
          obsBadgeText = "LIVE";
          obsBadgeTone = "red";
          obsDynamicLabel = formatDurationCompact(obsStatus.stream_seconds);
        }
        break;
      case "toggle_replay_buffer":
      case "save_replay_buffer":
        if (obsStatus.replay_buffer_active) {
          obsStateActive = true;
          obsBadgeText = "ON";
          obsBadgeTone = "emerald";
        }
        break;
      case "toggle_virtual_cam":
        if (obsStatus.virtual_cam_active) {
          obsStateActive = true;
          obsBadgeText = "CAM";
          obsBadgeTone = "emerald";
        }
        break;
      case "toggle_studio_mode":
        if (obsStatus.studio_mode_enabled) {
          obsStateActive = true;
          obsBadgeText = "ON";
          obsBadgeTone = "cyan";
        }
        break;
      case "switch_scene":
        if (
          obsStatus.current_scene &&
          obsAction.scene_name.trim().toLowerCase() === obsStatus.current_scene.toLowerCase()
        ) {
          obsStateActive = true;
          obsBadgeText = "LIVE";
          obsBadgeTone = "cyan";
        }
        break;
      case "set_preview_scene":
        if (
          obsStatus.studio_mode_enabled &&
          obsStatus.current_preview_scene &&
          obsAction.scene_name.trim().toLowerCase() ===
            obsStatus.current_preview_scene.toLowerCase()
        ) {
          obsStatePaused = true;
          obsBadgeText = "PRV";
          obsBadgeTone = "amber";
        }
        break;
      case "toggle_input_mute":
      case "set_input_mute": {
        const muted = obsStatus.muted_inputs[obsAction.input_name.trim()];
        if (muted === true) {
          obsStateDanger = true;
          obsBadgeText = "MUTED";
          obsBadgeTone = "red";
        } else if (muted === false) {
          obsBadgeText = "ON";
          obsBadgeTone = "emerald";
        }
        break;
      }
      case "toggle_scene_item":
      case "set_scene_item_enabled": {
        const enabled =
          obsStatus.scene_items_enabled[obsAction.scene_name.trim()]?.[
            obsAction.item_name.trim()
          ];
        if (enabled === true) {
          obsStateActive = true;
          obsBadgeText = "ON";
          obsBadgeTone = "emerald";
        } else if (enabled === false) {
          obsStateDimmed = true;
          obsBadgeText = "OFF";
          obsBadgeTone = "zinc";
        }
        break;
      }
      case "toggle_source_filter":
      case "set_source_filter_enabled": {
        const enabled =
          obsStatus.filters_enabled[obsAction.source_name.trim()]?.[
            obsAction.filter_name.trim()
          ];
        if (enabled === true) {
          obsStateActive = true;
          obsBadgeText = "ON";
          obsBadgeTone = "emerald";
        } else if (enabled === false) {
          obsStateDimmed = true;
          obsBadgeText = "OFF";
          obsBadgeTone = "zinc";
        }
        break;
      }
    }
  }

  const isAnyDanger = isLatchedMute || obsStateDanger;
  const rawAccent = isNumLockReserved
    ? deckActive
      ? "#22d3ee"
      : "#64748b"
    : isAutoBack
    ? "#fbbf24"
    : isMicMuteAction
    ? micMuted
      ? "#f43f5e"
      : "#10b981"
    : isSpeakerMuteAction && effectiveOutputMuted
    ? "#f43f5e"
    : obsStateDanger
    ? "#ef4444"
    : obsStatePaused
    ? "#f59e0b"
    : obsStateActive
    ? obsBadgeTone === "cyan"
      ? "#22d3ee"
      : "#10b981"
    : binding?.accent_color ?? "#334155";

  const effectiveAccent = isLight ? toLightSafeColor(rawAccent) : rawAccent;
  const darkBg = isNumLockReserved
    ? deckActive
      ? "#11252a"
      : "#161922"
    : isAutoBack
    ? "#24221b"
    : isAnyDanger
    ? "#3b131e"
    : obsStatePaused
    ? "#2f2210"
    : binding?.bg_color ?? "#131722";

  const tileBg = isLight
    ? isAnyDanger
      ? "linear-gradient(155deg, rgba(255,228,234,0.96) 0%, rgba(254,205,215,0.9) 100%)"
      : obsStatePaused
      ? "linear-gradient(155deg, rgba(255,247,224,0.96) 0%, rgba(254,234,184,0.9) 100%)"
      : obsStateActive
      ? "linear-gradient(155deg, rgba(232,253,245,0.96) 0%, rgba(209,250,229,0.88) 100%)"
      : binding || isNumLockReserved || isAutoBack
      ? "linear-gradient(155deg, rgba(255,255,255,0.94) 0%, rgba(241,246,255,0.82) 100%)"
      : "rgba(255,255,255,0.45)"
    : `radial-gradient(120% 95% at 50% 10%, ${effectiveAccent}28 0%, ${darkBg} 70%)`;

  const borderColor = isAnyDanger
    ? isLight
      ? "#e11d48"
      : "#ef4444"
    : obsStatePaused
    ? "#f59e0b"
    : obsStateActive || isPressed
    ? effectiveAccent
    : isLight
    ? binding || isNumLockReserved || isAutoBack
      ? "rgba(255,255,255,0.92)"
      : "rgba(100,116,139,0.28)"
    : `${effectiveAccent}48`;

  const hasContent = Boolean(binding || isNumLockReserved || isAutoBack);
  const isBlockedByDeckOff = !deckActive && !isNumLockReserved;
  const iconSize = landscape ? 24 : 26;
  const labelColor = isLight
    ? isAnyDanger
      ? "#9f1239"
      : "#0f172a"
    : isAnyDanger
    ? "#ffe4e6"
    : binding?.text_color || "#f4f4f5";

  const obsBadgeClass =
    obsBadgeTone === "red"
      ? "bg-rose-600 text-white nd-keep-white"
      : obsBadgeTone === "amber"
      ? "bg-amber-500 text-slate-950"
      : obsBadgeTone === "cyan"
      ? isLight
        ? "bg-cyan-600 text-white nd-keep-white"
        : "bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/50"
      : obsBadgeTone === "zinc"
      ? "bg-zinc-700/75 text-zinc-300"
      : isLight
      ? "bg-emerald-600/20 text-emerald-800"
      : "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40";

  const isObsMutedKey =
    (obsAction?.op === "toggle_input_mute" || obsAction?.op === "set_input_mute") && obsStateDanger;

  const isRepeatable = Boolean(
    binding?.repeat_on_hold ||
      (audioAction &&
        (audioAction.command === "volume_up" || audioAction.command === "volume_down")) ||
      obsAction?.op === "adjust_input_volume"
  );

  const clearTileGesture = () => {
    const g = gestureRef.current;
    if (!g) return;
    if (g.holdTimer !== null) window.clearTimeout(g.holdTimer);
    if (g.startedHold) onPressEnd();
    gestureRef.current = null;
  };

  return (
    <button
      type="button"
      disabled={!hasContent || isBlockedByDeckOff}
      onPointerDown={(e) => {
        if (!hasContent || isBlockedByDeckOff) return;
        clearTileGesture();
        const state = {
          x: e.clientX,
          y: e.clientY,
          moved: false,
          startedHold: false,
          holdTimer: null as number | null,
        };
        if (isRepeatable) {
          state.holdTimer = window.setTimeout(() => {
            if (!state.moved && gestureRef.current === state) {
              state.startedHold = true;
              vibrateTap(12);
              onPressStart();
            }
          }, 150);
        }
        gestureRef.current = state;
      }}
      onPointerMove={(e) => {
        const g = gestureRef.current;
        if (!g || g.moved) return;
        if (Math.hypot(e.clientX - g.x, e.clientY - g.y) >= 14) {
          g.moved = true;
          if (g.holdTimer !== null) {
            window.clearTimeout(g.holdTimer);
            g.holdTimer = null;
          }
          if (g.startedHold) {
            g.startedHold = false;
            onPressEnd();
          }
        }
      }}
      onPointerUp={() => {
        const g = gestureRef.current;
        if (!g) return;
        if (g.holdTimer !== null) window.clearTimeout(g.holdTimer);
        gestureRef.current = null;
        if (g.startedHold) {
          onPressEnd();
        } else if (!g.moved) {
          vibrateTap(12);
          onSingleTap();
        }
      }}
      onPointerCancel={clearTileGesture}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        ...gridStyle,
        background: tileBg,
        borderColor,
        touchAction: "pan-y",
        WebkitTapHighlightColor: "transparent",
        ["--key-glow" as string]: isLight ? `${effectiveAccent}45` : `${effectiveAccent}80`,
      }}
      className={[
        "deck-keycap relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border p-2 text-center select-none outline-none",
        hasContent ? (isLight ? "nd-glass-tile" : "nd-oled-tile") : "deck-keycap-empty opacity-45",
        isAnyDanger && !isPressed ? "deck-keycap-latched" : "",
        isBlockedByDeckOff
          ? "opacity-40"
          : obsStateDimmed && !isPressed
          ? "opacity-70"
          : "",
        isPressed ? "deck-keycap-pressed" : "",
      ].join(" ")}
    >
      {pulseSeq > 0 && (
        <span
          key={pulseSeq}
          style={{
            borderColor: effectiveAccent,
            background: `radial-gradient(circle, ${effectiveAccent}38 0%, transparent 72%)`,
          }}
          className="deck-key-ripple pointer-events-none absolute inset-1 rounded-xl border-2"
        />
      )}

      {/* Subtle corner key engraving */}
      <span
        style={{ color: isLight ? "#64748b" : "rgba(161,161,170,0.68)" }}
        className="pointer-events-none absolute left-2 top-1.5 font-mono text-[9px] font-bold uppercase"
      >
        {capLabel}
      </span>

      {/* Top-right live indicator badges */}
      {isNumLockReserved && (
        <span
          className={`pointer-events-none absolute right-2 top-2 h-2 w-2 rounded-full ${
            deckActive ? "bg-cyan-400 shadow-[0_0_8px_#22d3ee]" : "bg-zinc-600"
          }`}
        />
      )}
      {!isNumLockReserved && isLatchedMute && (
        <span className="pointer-events-none absolute right-2 top-2 h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]" />
      )}
      {!isNumLockReserved && !isLatchedMute && obsBadgeText && (
        <span
          className={`pointer-events-none absolute right-1.5 top-1.5 flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase leading-none ${obsBadgeClass}`}
        >
          {obsPulseDot && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />}
          <span>{obsBadgeText}</span>
        </span>
      )}
      {!isNumLockReserved && !isLatchedMute && isCycleMixerAction && (
        <span className="pointer-events-none absolute right-1.5 top-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300">
          {selectedMixerSession
            ? selectedMixerSession.muted
              ? "MUTE"
              : `${selectedMixerSession.volume}%`
            : speakerMuted
            ? "MUTE"
            : `${speakerVolume}%`}
        </span>
      )}
      {!isNumLockReserved &&
        !isLatchedMute &&
        !obsBadgeText &&
        isOutputAudioAction &&
        effectiveAudioSession?.icon_data_url && (
          <img
            src={effectiveAudioSession.icon_data_url}
            alt={effectiveAudioSession.display_name}
            className="pointer-events-none absolute right-1.5 top-1.5 h-4 w-4 rounded-sm object-contain"
            draggable={false}
          />
        )}

      {/* Center Content */}
      {isNumLockReserved ? (
        <div className="flex flex-col items-center gap-1 pt-1">
          <Power size={22} style={{ color: effectiveAccent }} />
          <span
            className="font-mono text-[10px] font-bold uppercase"
            style={{ color: labelColor }}
          >
            {deckActive ? "DECK ON" : "DECK OFF"}
          </span>
          <span className="text-[9px] text-zinc-500">LED {numlockOn ? "ON" : "OFF"}</span>
        </div>
      ) : isAutoBack ? (
        <div className="flex flex-col items-center gap-1 pt-1">
          <CornerUpLeft size={iconSize} style={{ color: effectiveAccent }} />
          <span className="text-[11px] font-bold" style={{ color: labelColor }}>
            Back
          </span>
        </div>
      ) : binding ? (
        <div className="flex w-full flex-col items-center justify-center gap-1.5 pt-1">
          {isMicMuteAction && micMuted ? (
            <MicOff size={iconSize} style={{ color: isLight ? "#e11d48" : "#fb7185" }} />
          ) : isObsMutedKey &&
            binding.icon.kind === "lucide" &&
            (binding.icon.name === "Mic" || binding.icon.name === "Volume2") ? (
            binding.icon.name === "Mic" ? (
              <MicOff size={iconSize} style={{ color: isLight ? "#e11d48" : "#fb7185" }} />
            ) : (
              <VolumeX size={iconSize} style={{ color: isLight ? "#e11d48" : "#fb7185" }} />
            )
          ) : isSpeakerMuteAction && effectiveOutputMuted ? (
            <VolumeX size={iconSize} style={{ color: isLight ? "#e11d48" : "#fb7185" }} />
          ) : isCycleMixerAction && selectedMixerSession?.icon_data_url ? (
            <img
              src={selectedMixerSession.icon_data_url}
              alt={selectedMixerSession.display_name}
              style={{ width: iconSize + 2, height: iconSize + 2 }}
              className="rounded-md object-contain"
              draggable={false}
            />
          ) : (
            <KeyIconView icon={binding.icon} color={effectiveAccent} size={iconSize} />
          )}

          {binding.show_label && (
            <span
              style={{ color: labelColor }}
              className="max-w-full truncate px-1 text-[11px] font-semibold leading-tight"
            >
              {isMicMuteAction && micMuted
                ? "Mic Muted"
                : isCycleMixerAction && selectedMixerSession
                ? selectedMixerSession.display_name
                : obsDynamicLabel ?? binding.label}
            </span>
          )}
        </div>
      ) : (
        <span className="text-xs text-zinc-600">—</span>
      )}

      {/* Bottom glow bar */}
      {hasContent && (
        <span
          className={`pointer-events-none absolute bottom-0 rounded-full transition-all duration-100 ${
            isPressed || isAnyDanger || obsStateActive || obsStatePaused
              ? "left-2 right-2 h-[3px] opacity-100"
              : "left-4 right-4 h-[2px] opacity-80"
          }`}
          style={{
            backgroundColor: effectiveAccent,
            boxShadow:
              (isPressed || isAnyDanger || obsStateActive) && !isLight
                ? `0 0 12px ${effectiveAccent}`
                : undefined,
          }}
        />
      )}
    </button>
  );
}

export default function MobileApp() {
  const [token, setToken] = useState<string>(() => getInitialMobileToken());
  const [pinInput, setPinInput] = useState<string>(() => formatPairingToken(getInitialMobileToken()));
  const [pinError, setPinError] = useState<string | null>(null);
  const [verifyingPin, setVerifyingPin] = useState(false);

  const [connState, setConnState] = useState<ConnState>(
    getInitialMobileToken() ? "connecting" : "unauthorized"
  );
  const [snapshot, setSnapshot] = useState<FrontendStateSnapshot | null>(null);
  const [pressedKeys, setPressedKeys] = useState<Partial<Record<NumpadKey, boolean>>>({});
  const [pulseSeq, setPulseSeq] = useState<Partial<Record<NumpadKey, number>>>({});
  const [toast, setToast] = useState<ToastEvent | null>(null);
  const [mixerOpen, setMixerOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [wakeLockOn, setWakeLockOn] = useState(false);
  const [themeOverride, setThemeOverride] = useState<"dark" | "light" | null>(() => {
    try {
      const saved = window.localStorage.getItem("numdeck_mobile_theme");
      return saved === "dark" || saved === "light" ? saved : null;
    } catch {
      return null;
    }
  });
  const [landscape, setLandscape] = useState<boolean>(
    () => typeof window !== "undefined" && window.innerWidth > window.innerHeight + 60
  );

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const heldKeyRef = useRef<NumpadKey | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const resolvedTheme: "dark" | "light" =
    themeOverride ??
    (snapshot?.config.settings.theme === "light" ? "light" : "dark");
  const isLight = resolvedTheme === "light";

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme;
    document.documentElement.classList.toggle("dark", resolvedTheme === "dark");
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", resolvedTheme === "light" ? "#dbe8f8" : "#0c0e14");
    }
  }, [resolvedTheme]);

  useEffect(() => {
    const onResize = () => {
      setLandscape(window.innerWidth > window.innerHeight + 60);
    };
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    window.addEventListener("resize", onResize);
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      window.removeEventListener("resize", onResize);
      document.removeEventListener("fullscreenchange", onFsChange);
    };
  }, []);

  const showToast = useCallback((ev: ToastEvent) => {
    setToast(ev);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  useEffect(() => {
    if (!token) {
      setConnState("unauthorized");
      return;
    }

    let cancelled = false;
    let pingInterval: number | null = null;

    const connect = () => {
      if (cancelled) return;
      setConnState((prev) => (prev === "connected" ? "connected" : "connecting"));
      const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${proto}//${window.location.host}/ws?token=${encodeURIComponent(token)}`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        if (cancelled) {
          ws.close();
          return;
        }
        setConnState("connected");
        setPinError(null);
        pingInterval = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send('{"type":"ping"}');
          }
        }, 15000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data));
          if (msg.type === "state" && msg.snapshot) {
            setSnapshot(msg.snapshot);
          } else if (msg.type === "key_state" && msg.key) {
            const k = msg.key as NumpadKey;
            setPressedKeys((p) => ({ ...p, [k]: Boolean(msg.pressed) }));
            if (msg.pressed) {
              setPulseSeq((s) => ({ ...s, [k]: (s[k] ?? 0) + 1 }));
            }
          } else if (msg.type === "toast" && msg.message) {
            showToast({ kind: msg.kind ?? "info", message: String(msg.message) });
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = async (ev) => {
        if (pingInterval) {
          window.clearInterval(pingInterval);
          pingInterval = null;
        }
        if (cancelled) return;

        // Check if token was rejected / rotated (policy close 1008 or HTTP 401 before open)
        if (ev.code === 1008) {
          setConnState("unauthorized");
          setPinError("Pairing token was rotated on PC. Re-scan QR code or enter new PIN.");
          return;
        }
        try {
          const check = await fetch(`/api/verify?token=${encodeURIComponent(token)}`, {
            cache: "no-store",
          });
          if (check.status === 401) {
            setConnState("unauthorized");
            setPinError("Invalid or expired pairing code. Re-scan QR code on PC.");
            return;
          }
        } catch {
          // PC unreachable / Wi-Fi hiccup -> retry cleanly
        }

        setConnState("offline");
        reconnectTimerRef.current = window.setTimeout(connect, 2200);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (pingInterval) window.clearInterval(pingInterval);
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [token, showToast]);

  const toggleWakeLock = async () => {
    try {
      if (wakeLockRef.current) {
        await wakeLockRef.current.release();
        wakeLockRef.current = null;
        setWakeLockOn(false);
        return;
      }
      const wlApi = (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
      if (wlApi) {
        const sentinel = await wlApi.request("screen");
        wakeLockRef.current = sentinel;
        setWakeLockOn(true);
        showToast({ kind: "info", message: "Screen Wake Lock ON" });
      }
    } catch {
      setWakeLockOn(false);
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // iOS Safari uses Add to Home Screen for fullscreen
    }
  };

  const toggleTheme = () => {
    const next = isLight ? "dark" : "light";
    setThemeOverride(next);
    try {
      window.localStorage.setItem("numdeck_mobile_theme", next);
    } catch {
      // ignore
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizePairingToken(pinInput);
    if (cleaned.length < 6) {
      setPinError("Enter the 8-character Pairing Code shown in NumDeck Settings.");
      return;
    }
    setVerifyingPin(true);
    setPinError(null);
    try {
      const resp = await fetch(`/api/verify?token=${encodeURIComponent(cleaned)}`, {
        cache: "no-store",
      });
      if (!resp.ok) {
        setPinError("Invalid pairing code. Check Settings → Mobile Remote on PC.");
        return;
      }
      saveMobileToken(cleaned);
      setToken(cleaned);
      setConnState("connecting");
    } catch {
      setPinError("Cannot reach NumDeck PC on Wi-Fi.");
    } finally {
      setVerifyingPin(false);
    }
  };

  const handleLogout = () => {
    saveMobileToken("");
    setToken("");
    setSnapshot(null);
    setPinInput("");
    setConnState("unauthorized");
  };

  const profile = useMemo(() => {
    if (!snapshot) return null;
    return (
      snapshot.config.profiles.find((p) => p.id === snapshot.active_profile_id) ??
      snapshot.config.profiles[0] ??
      null
    );
  }, [snapshot]);

  const bindings: Partial<Record<NumpadKey, KeyBinding>> = useMemo(() => {
    if (!snapshot || !profile) return {};
    if (snapshot.folder_breadcrumbs.length > 0) {
      const lastId = snapshot.folder_breadcrumbs[snapshot.folder_breadcrumbs.length - 1].id;
      return profile.folders[lastId]?.bindings ?? {};
    }
    const page = profile.pages[Math.min(snapshot.active_page_index, profile.pages.length - 1)];
    return page?.bindings ?? {};
  }, [snapshot, profile]);

  // ── Pairing / Token Entry Screen ──
  if (connState === "unauthorized") {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#0c0e14] p-5 text-zinc-100">
        <form
          onSubmit={handlePinSubmit}
          className="w-full max-w-sm space-y-5 rounded-3xl border border-white/10 bg-[#121622] p-6 shadow-2xl"
        >
          <div className="flex flex-col items-center text-center">
            <NumDeckLogo size={56} className="mb-3 drop-shadow-[0_6px_18px_rgba(56,189,248,0.28)]" />
            <h1 className="text-lg font-bold tracking-tight text-white">NumDeck Mobile</h1>
            <p className="mt-1 text-xs text-zinc-400">
              Scan the QR Code in NumDeck PC Settings → Mobile Remote, or enter the Pairing Code below.
            </p>
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <KeyRound size={12} className="text-sky-400" />
              <span>Pairing Code</span>
            </label>
            <input
              type="text"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX"
              autoComplete="off"
              autoCapitalize="characters"
              className="w-full rounded-2xl border border-white/15 bg-[#0b0d14] px-4 py-3 text-center font-mono text-lg font-bold tracking-[0.22em] text-white outline-none focus:border-sky-400"
            />
            {pinError && <p className="text-center text-xs text-rose-400">{pinError}</p>}
          </div>

          <button
            type="submit"
            disabled={verifyingPin}
            className="flex w-full items-center justify-center gap-2 rounded-2xl bg-sky-500 py-3 text-sm font-bold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-50"
          >
            <Smartphone size={16} />
            <span>{verifyingPin ? "Connecting..." : "Connect to PC"}</span>
          </button>
        </form>
      </div>
    );
  }

  // ── Loading / Initial Sync ──
  if (!snapshot) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[#0c0e14] p-6 text-zinc-300">
        <NumDeckLogo size={48} className="animate-pulse" />
        <div className="text-sm font-semibold">
          {connState === "offline" ? "Reconnecting to NumDeck PC..." : "Syncing Stream Deck..."}
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="mt-2 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-400"
        >
          Change Pairing Code
        </button>
      </div>
    );
  }

  const inFolder = snapshot.folder_breadcrumbs.length > 0;
  const numLockFree = isNumLockSlotFree(snapshot.config.settings);
  const disableKbWhenConnected = Boolean(
    snapshot.config.settings.mobile?.disable_keyboard_when_connected
  );
  const toggleDisableKeyboard = () => {
    vibrateTap(10);
    sendWs({ type: "set_disable_keyboard", disabled: !disableKbWhenConnected });
  };
  const toggleMasterDeckActive = () => {
    vibrateTap(12);
    sendWs({ type: "set_deck_active", active: !snapshot.deck_active });
  };
  const isIdLang = snapshot.config.settings.language === "id";
  const activeMixerSession = snapshot.selected_audio_app
    ? snapshot.audio_sessions.find(
        (s) => s.app_id.toLowerCase() === snapshot.selected_audio_app?.toLowerCase()
      ) ?? null
    : null;
  const currentAudioVol = activeMixerSession
    ? activeMixerSession.volume
    : snapshot.speaker_volume;
  const currentAudioMuted = activeMixerSession
    ? activeMixerSession.muted
    : snapshot.speaker_muted;

  const triggerSingleTap = (key: NumpadKey) => {
    const isNumLockToggle = !numLockFree && key === "NumLock";
    if (!snapshot.deck_active && !isNumLockToggle) return;
    sendWs({ type: "trigger_key", key });
  };
  const startKeyHold = (key: NumpadKey) => {
    const isNumLockToggle = !numLockFree && key === "NumLock";
    if (!snapshot.deck_active && !isNumLockToggle) return;
    heldKeyRef.current = key;
    sendWs({ type: "key_hold_start", key });
  };
  const stopKeyHold = (key: NumpadKey) => {
    if (heldKeyRef.current === key) {
      heldKeyRef.current = null;
      sendWs({ type: "key_hold_stop", key });
    }
  };

  const handleDeckPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (mixerOpen || inFolder || !profile || profile.pages.length <= 1) return;
    swipeStartRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
  };

  const handleDeckPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || mixerOpen || inFolder || !profile || profile.pages.length <= 1) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dt = Date.now() - start.time;
    if (dt < 700 && Math.abs(dx) >= 54 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      const nextIdx =
        dx < 0
          ? Math.min(profile.pages.length - 1, snapshot.active_page_index + 1)
          : Math.max(0, snapshot.active_page_index - 1);
      if (nextIdx !== snapshot.active_page_index) {
        vibrateTap(15);
        sendWs({ type: "switch_page", page_index: nextIdx });
        showToast({
          kind: "info",
          message: `${profile.pages[nextIdx]?.name ?? `Page ${nextIdx + 1}`} (${nextIdx + 1}/${profile.pages.length})`,
        });
      }
    }
  };

  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden bg-[#0c0e14] text-zinc-100"
      style={{
        paddingTop: "env(safe-area-inset-top)",
        paddingBottom: "env(safe-area-inset-bottom)",
        paddingLeft: "env(safe-area-inset-left)",
        paddingRight: "env(safe-area-inset-right)",
      }}
    >
      {/* Top Mobile Companion Header — 2 compact rows on narrow Portrait, 1 row on wide/Landscape */}
      <header className="flex shrink-0 flex-col gap-1.5 border-b border-white/10 bg-[#10131c] px-2.5 py-2 sm:flex-row sm:items-center sm:justify-between sm:gap-2">
        {/* Row 1 (Mobile) / Left+Right Utility Cluster */}
        <div className="flex min-w-0 items-center justify-between gap-2 sm:flex-1 sm:justify-start">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-initial">
            <div className="relative shrink-0">
              <NumDeckLogo size={26} />
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#10131c] ${
                  connState === "connected"
                    ? "bg-emerald-400"
                    : connState === "connecting"
                    ? "animate-pulse bg-amber-400"
                    : "bg-rose-500"
                }`}
              />
            </div>

            {/* Profile dropdown */}
            <select
              value={snapshot.active_profile_id}
              onChange={(e) => sendWs({ type: "switch_profile", profile_id: e.target.value })}
              className="min-w-0 flex-1 truncate rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1 text-xs font-semibold text-zinc-100 outline-none sm:w-auto sm:max-w-[150px] sm:flex-initial"
            >
              {snapshot.config.profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Utility icons visible on Row 1 in narrow Portrait */}
          <div className="flex shrink-0 items-center gap-1 sm:hidden">
            <button
              type="button"
              onClick={toggleDisableKeyboard}
              title={
                disableKbWhenConnected
                  ? "Mobile-Only ON (PC keyboard paused) — tap to re-enable PC keyboard"
                  : "PC keyboard active — tap to pause PC keyboard (Mobile-Only mode)"
              }
              className={`rounded-lg border p-1.5 ${
                disableKbWhenConnected
                  ? "border-amber-400/55 bg-amber-500/20 text-amber-200"
                  : "border-white/10 bg-white/5 text-zinc-400"
              }`}
            >
              {disableKbWhenConnected ? <KeyboardOff size={13} /> : <Keyboard size={13} />}
            </button>
            <button
              type="button"
              onClick={toggleWakeLock}
              title="Keep Screen Awake"
              className={`rounded-lg border p-1.5 ${
                wakeLockOn
                  ? "border-amber-400/50 bg-amber-500/20 text-amber-300"
                  : "border-white/10 bg-white/5 text-zinc-400"
              }`}
            >
              <Zap size={13} />
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              title="Toggle Dark / Light Glass"
              className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-300"
            >
              {isLight ? <Moon size={13} /> : <Sun size={13} />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title="Toggle Fullscreen"
              className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-300"
            >
              {isFullscreen ? <Minimize size={13} /> : <Maximize size={13} />}
            </button>
            <button
              type="button"
              onClick={handleLogout}
              title="Disconnect / Change PIN"
              className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-400 hover:text-rose-300"
            >
              <LogOut size={13} />
            </button>
          </div>
        </div>

        {/* Row 2 (Mobile) / Center-Right Deck Power + Pages + OBS + Audio Mixer (never overlaps!) */}
        <div className="flex min-w-0 items-center justify-between gap-2 sm:flex-initial sm:justify-end">
          <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto sm:flex-initial">
            {/* Master Deck ON/OFF Power Toggle */}
            <button
              type="button"
              onClick={toggleMasterDeckActive}
              title={
                snapshot.deck_active
                  ? isIdLang
                    ? "NumDeck AKTIF — ketuk untuk matikan (OFF)"
                    : "NumDeck ACTIVE — tap to turn OFF"
                  : isIdLang
                  ? "NumDeck MATI (OFF) — ketuk untuk menyalakan"
                  : "NumDeck OFF — tap to turn ON"
              }
              className={`flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] font-bold transition-colors ${
                snapshot.deck_active
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                  : "border-zinc-500/40 bg-zinc-500/15 text-zinc-400"
              }`}
            >
              <Power size={11} />
              <span>{snapshot.deck_active ? "ON" : "OFF"}</span>
            </button>

            {/* Page Tabs or Folder Back */}
            {inFolder ? (
              <button
                type="button"
                onClick={() => sendWs({ type: "exit_folder", to_root: false })}
                className="flex shrink-0 items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-200"
              >
                <CornerUpLeft size={12} />
                <span className="max-w-[110px] truncate">
                  {snapshot.folder_breadcrumbs[snapshot.folder_breadcrumbs.length - 1].name}
                </span>
              </button>
            ) : (
              profile &&
              profile.pages.length > 1 && (
                <div className="flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[#0b0d14] p-0.5">
                  {profile.pages.map((pg, idx) => (
                    <button
                      key={pg.id}
                      type="button"
                      onClick={() => sendWs({ type: "switch_page", page_index: idx })}
                      className={`rounded-md px-2.5 py-0.5 font-mono text-[11px] font-bold transition-colors ${
                        idx === snapshot.active_page_index
                          ? "bg-indigo-500/30 text-indigo-200"
                          : "text-zinc-400"
                      }`}
                    >
                      {idx + 1}
                    </button>
                  ))}
                </div>
              )
            )}

            {/* Live OBS Stream/Rec Pill */}
            {snapshot.obs_status?.connected &&
              (snapshot.obs_status.streaming || snapshot.obs_status.recording) && (
                <span className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-bold text-rose-300">
                  <ObsIcon size={11} />
                  {snapshot.obs_status.streaming
                    ? `LIVE ${formatDurationCompact(snapshot.obs_status.stream_seconds)}`
                    : `REC ${formatDurationCompact(snapshot.obs_status.record_seconds)}`}
                </span>
              )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => setMixerOpen((v) => !v)}
              title="Audio Mixer"
              className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border px-2 py-1 text-[11px] font-semibold sm:py-1.5 ${
                mixerOpen
                  ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
                  : "border-white/10 bg-white/5 text-zinc-300"
              }`}
            >
              <SlidersHorizontal size={13} />
              <span className="font-mono text-[10px]">
                {currentAudioMuted ? "M" : `${currentAudioVol}%`}
              </span>
              {mixerOpen ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
            </button>

            {/* Utility icons on wide/Landscape screens */}
            <div className="hidden shrink-0 items-center gap-1 sm:flex">
              <button
                type="button"
                onClick={toggleDisableKeyboard}
                title={
                  disableKbWhenConnected
                    ? "Mobile-Only ON (PC keyboard paused) — tap to re-enable PC keyboard"
                    : "PC keyboard active — tap to pause PC keyboard (Mobile-Only mode)"
                }
                className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[10px] font-semibold ${
                  disableKbWhenConnected
                    ? "border-amber-400/55 bg-amber-500/20 text-amber-200"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                {disableKbWhenConnected ? <KeyboardOff size={13} /> : <Keyboard size={13} />}
                <span>{disableKbWhenConnected ? "KB OFF" : "KB ON"}</span>
              </button>
              <button
                type="button"
                onClick={toggleWakeLock}
                title="Keep Screen Awake"
                className={`rounded-lg border p-1.5 ${
                  wakeLockOn
                    ? "border-amber-400/50 bg-amber-500/20 text-amber-300"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                <Zap size={13} />
              </button>
              <button
                type="button"
                onClick={toggleTheme}
                title="Toggle Dark / Light Glass"
                className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-300"
              >
                {isLight ? <Moon size={13} /> : <Sun size={13} />}
              </button>
              <button
                type="button"
                onClick={toggleFullscreen}
                title="Toggle Fullscreen"
                className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-300"
              >
                {isFullscreen ? <Minimize size={13} /> : <Maximize size={13} />}
              </button>
              <button
                type="button"
                onClick={handleLogout}
                title="Disconnect / Change PIN"
                className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-zinc-400 hover:text-rose-300"
              >
                <LogOut size={13} />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Reconnecting Offline Banner */}
      {connState !== "connected" && (
        <div className="flex shrink-0 items-center justify-center gap-2 bg-amber-500/20 px-3 py-1 text-[11px] font-semibold text-amber-200">
          {connState === "offline" ? <WifiOff size={12} /> : <Wifi size={12} className="animate-pulse" />}
          <span>
            {connState === "offline"
              ? "Connection lost — reconnecting to PC..."
              : "Connecting to NumDeck PC..."}
          </span>
        </div>
      )}

      {/* Deck OFF Tap-to-Enable Banner (works in all modes including Always On / Custom Hotkey) */}
      {connState === "connected" && !snapshot.deck_active && (
        <button
          type="button"
          onClick={toggleMasterDeckActive}
          className="flex shrink-0 items-center justify-center gap-2 border-b border-zinc-500/25 bg-zinc-800/70 px-3 py-1.5 text-[11px] font-semibold text-zinc-200 transition-colors hover:bg-emerald-500/20"
        >
          <Power size={12} className="text-zinc-400" />
          <span>
            {isIdLang
              ? "NumDeck sedang OFF — Ketuk di sini untuk menyalakan"
              : "NumDeck is OFF — Tap here to turn ON"}
          </span>
        </button>
      )}

      {/* Live Now Playing Media Bar (Deck View — inside Audio Fader Console it renders natively integrated!) */}
      {connState === "connected" && !mixerOpen && snapshot.now_playing && (
        <NowPlayingBar
          nowPlaying={snapshot.now_playing}
          variant="mobile"
          isIdLang={isIdLang}
          onMediaCommand={(command) => {
            vibrateTap(10);
            sendWs({ type: "media_control", command });
          }}
        />
      )}

      {/* Fullscreen GoXLR / Stream Deck+ Vertical Audio Fader Console OR Adaptive Touch Deck Grid */}
      {mixerOpen ? (
        <main className="relative flex-1 overflow-hidden">
          <MobileFaderMixer
            masterVolume={snapshot.speaker_volume}
            masterMuted={snapshot.speaker_muted}
            micMuted={snapshot.mic_muted}
            sessions={snapshot.audio_sessions}
            selectedAudioApp={snapshot.selected_audio_app}
            nowPlaying={snapshot.now_playing ?? null}
            landscape={landscape}
            isLight={isLight}
            isIdLang={isIdLang}
            onSetVolume={(app_id, volume) =>
              sendWs({ type: "set_audio_volume", app_id, volume })
            }
            onToggleMute={(app_id) => {
              vibrateTap(10);
              sendWs({ type: "toggle_audio_mute", app_id });
            }}
            onToggleMicMute={() => {
              vibrateTap(12);
              sendWs({ type: "toggle_mic_mute" });
            }}
            onSelectAudioApp={(app_id) => {
              vibrateTap(8);
              sendWs({ type: "select_audio_app", app_id });
            }}
            onMediaCommand={(command) => {
              vibrateTap(10);
              sendWs({ type: "media_control", command });
            }}
            onClose={() => setMixerOpen(false)}
          />
        </main>
      ) : (
        <main
          onPointerDown={handleDeckPointerDown}
          onPointerUp={handleDeckPointerUp}
          onPointerCancel={() => {
            swipeStartRef.current = null;
          }}
          style={{ touchAction: "pan-y" }}
          className="relative flex flex-1 flex-col overflow-hidden p-2.5"
        >
          {landscape ? (
            /* Landscape Stream Deck XL 6×3 Grid */
            <div
              className="grid flex-1 w-full gap-2"
              style={{
                gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
                gridTemplateRows: "repeat(3, minmax(0, 1fr))",
              }}
            >
              {LANDSCAPE_KEY_ORDER.map((key) => {
                const cap = getSlotTriggerCap(key, snapshot.config.settings);
                return (
                  <MobileTouchTile
                    key={key}
                    keyId={key}
                    capLabel={cap.label}
                    binding={bindings[key]}
                    isNumLockReserved={!numLockFree && key === "NumLock"}
                    isAutoBack={inFolder && key === "Divide"}
                    isPressed={Boolean(pressedKeys[key])}
                    pulseSeq={pulseSeq[key] ?? 0}
                    isLight={isLight}
                    deckActive={snapshot.deck_active}
                    numlockOn={snapshot.numlock_on}
                    micMuted={snapshot.mic_muted}
                    speakerMuted={snapshot.speaker_muted}
                    speakerVolume={snapshot.speaker_volume}
                    audioSessions={snapshot.audio_sessions}
                    selectedAudioApp={snapshot.selected_audio_app}
                    obsStatus={snapshot.obs_status}
                    landscape
                    onSingleTap={() => triggerSingleTap(key)}
                    onPressStart={() => startKeyHold(key)}
                    onPressEnd={() => stopKeyHold(key)}
                  />
                );
              })}
            </div>
          ) : (
            /* Portrait 4×5 Numpad Tactile Grid */
            <div
              className="grid flex-1 w-full gap-2"
              style={{
                gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                gridTemplateRows: "repeat(5, minmax(0, 1fr))",
              }}
            >
              {NUMPAD_LAYOUT.map((spec) => {
                const cap = getSlotTriggerCap(spec.key, snapshot.config.settings);
                return (
                  <MobileTouchTile
                    key={spec.key}
                    keyId={spec.key}
                    capLabel={cap.label}
                    binding={bindings[spec.key]}
                    isNumLockReserved={!numLockFree && spec.key === "NumLock"}
                    isAutoBack={inFolder && spec.key === "Divide"}
                    isPressed={Boolean(pressedKeys[spec.key])}
                    pulseSeq={pulseSeq[spec.key] ?? 0}
                    isLight={isLight}
                    deckActive={snapshot.deck_active}
                    numlockOn={snapshot.numlock_on}
                    micMuted={snapshot.mic_muted}
                    speakerMuted={snapshot.speaker_muted}
                    speakerVolume={snapshot.speaker_volume}
                    audioSessions={snapshot.audio_sessions}
                    selectedAudioApp={snapshot.selected_audio_app}
                    obsStatus={snapshot.obs_status}
                    landscape={false}
                    gridStyle={{
                      gridColumn: `${spec.colStart} / span ${spec.colSpan}`,
                      gridRow: `${spec.rowStart} / span ${spec.rowSpan}`,
                    }}
                    onSingleTap={() => triggerSingleTap(spec.key)}
                    onPressStart={() => startKeyHold(spec.key)}
                    onPressEnd={() => stopKeyHold(spec.key)}
                  />
                );
              })}
            </div>
          )}

          {/* Subtle Swipe Page Indicator Dots */}
          {!inFolder && profile && profile.pages.length > 1 && (
            <div className="mt-1.5 flex shrink-0 items-center justify-center gap-1.5">
              {profile.pages.map((pg, idx) => (
                <button
                  key={pg.id}
                  type="button"
                  onClick={() => {
                    vibrateTap(8);
                    sendWs({ type: "switch_page", page_index: idx });
                  }}
                  title={pg.name}
                  className={`h-1.5 rounded-full transition-all ${
                    idx === snapshot.active_page_index
                      ? "w-5 bg-sky-400"
                      : "w-1.5 bg-zinc-500/50"
                  }`}
                />
              ))}
            </div>
          )}

          {/* Toast overlay */}
          {toast && (
            <div className="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2">
              <div
                className={`rounded-full border px-4 py-1.5 text-xs font-semibold shadow-2xl backdrop-blur-md ${
                  toast.kind === "error"
                    ? "border-rose-500/50 bg-rose-950/90 text-rose-200"
                    : toast.kind === "success"
                    ? "border-emerald-500/50 bg-emerald-950/90 text-emerald-200"
                    : "border-sky-500/40 bg-[#141a2b]/95 text-sky-100"
                }`}
              >
                {toast.message}
              </div>
            </div>
          )}
        </main>
      )}
    </div>
  );
}

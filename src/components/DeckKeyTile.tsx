import { useDraggable, useDroppable } from "@dnd-kit/core";
import { AppWindow, CornerUpLeft, MicOff, VolumeX } from "lucide-react";
import type { CSSProperties } from "react";
import { t } from "../lib/i18n";
import { formatDurationCompact } from "../lib/obsStatus";
import type { NumpadKeySpec } from "../lib/numpadLayout";
import { toLightSafeColor, useResolvedTheme } from "../lib/themeColors";
import { useDeckStore } from "../store/useDeckStore";
import type { AudioAppSession, KeyBinding, Lang, ObsLiveStatus } from "../types/deck";
import { KeyIconView } from "./KeyIconView";
import { ObsIcon } from "./ObsIcon";

interface DeckKeyTileProps {
  spec: NumpadKeySpec;
  layoutCell?: { colStart: number; colSpan: number; rowStart: number; rowSpan: number } | null;
  triggerCapOverride?: string;
  isCustomTrigger?: boolean;
  binding?: KeyBinding;
  isSelected: boolean;
  isPressed: boolean;
  pulseSeq?: number;
  isNumLockReserved: boolean;
  isAutoBack: boolean;
  deckActive: boolean;
  numlockOn: boolean;
  micMuted: boolean;
  speakerMuted: boolean;
  speakerVolume: number;
  audioSessions?: AudioAppSession[];
  selectedAudioApp?: string | null;
  obsStatus?: ObsLiveStatus;
  lang: Lang;
  compact?: boolean;
  hudScale?: number;
  onSelect: () => void;
  onDoubleClick: () => void;
  onPressDown?: () => void;
  onContextMenu?: (e: React.MouseEvent) => void;
}

export function DeckKeyTile({
  spec,
  layoutCell,
  triggerCapOverride,
  isCustomTrigger = false,
  binding,
  isSelected,
  isPressed,
  pulseSeq = 0,
  isNumLockReserved,
  isAutoBack,
  deckActive,
  numlockOn,
  micMuted,
  speakerMuted,
  speakerVolume,
  audioSessions = [],
  selectedAudioApp = null,
  obsStatus,
  lang,
  compact = false,
  hudScale = 1,
  onSelect,
  onDoubleClick,
  onPressDown,
  onContextMenu,
}: DeckKeyTileProps) {
  const themeSetting = useDeckStore((s) => s.snapshot?.config.settings.theme);
  const isLight = useResolvedTheme(themeSetting) === "light";

  const canDrag = !compact && !isNumLockReserved && !isAutoBack && !!binding;
  const canDrop = !compact && !isNumLockReserved && !isAutoBack;

  const {
    attributes,
    listeners,
    setNodeRef: setDragRef,
    isDragging,
  } = useDraggable({
    id: `key-drag-${spec.key}`,
    data: { source: "deck-key", key: spec.key },
    disabled: !canDrag,
  });

  const { setNodeRef: setDropRef, isOver } = useDroppable({
    id: `key-drop-${spec.key}`,
    data: { targetKey: spec.key },
    disabled: !canDrop,
  });

  const setRefs = (el: HTMLButtonElement | null) => {
    setDragRef(el);
    setDropRef(el);
  };

  // Dynamic live latched & App Mixer state for audio buttons
  const audioAction = binding?.action.type === "audio_control" ? binding.action : null;
  const audioTarget = audioAction?.target ?? { kind: "mixer_active" as const };
  const selectedMixerSession = selectedAudioApp
    ? audioSessions.find(
        (s) => s.app_id.toLowerCase() === selectedAudioApp.toLowerCase()
      ) ?? null
    : null;
  const specificAudioSession =
    audioTarget.kind === "specific_app" && audioTarget.app_id
      ? audioSessions.find(
          (s) => s.app_id.toLowerCase() === audioTarget.app_id.toLowerCase()
        ) ?? null
      : null;

  const isMicMuteAction = audioAction?.command === "toggle_mic_mute";
  const isCycleMixerAction = audioAction?.command === "cycle_mixer_target";
  const isSelectMixerAction = audioAction?.command === "select_mixer_target";
  const isOutputAudioAction =
    audioAction !== null &&
    (audioAction.command === "volume_up" ||
      audioAction.command === "volume_down" ||
      audioAction.command === "set_volume" ||
      audioAction.command === "toggle_speaker_mute");
  const isSpeakerMuteAction = audioAction?.command === "toggle_speaker_mute";

  const effectiveAudioSession = isCycleMixerAction
    ? selectedMixerSession
    : isOutputAudioAction || isSelectMixerAction
    ? audioTarget.kind === "mixer_active"
      ? selectedMixerSession
      : audioTarget.kind === "specific_app"
      ? specificAudioSession
      : null
    : null;

  const effectiveOutputMuted = effectiveAudioSession
    ? effectiveAudioSession.muted
    : speakerMuted;
  const isLatchedMute =
    (isMicMuteAction && micMuted) || (isSpeakerMuteAction && effectiveOutputMuted);

  const isSelectMixerMatched =
    isSelectMixerAction &&
    ((audioTarget.kind === "master" && !selectedMixerSession) ||
      (audioTarget.kind === "specific_app" &&
        Boolean(selectedMixerSession) &&
        selectedMixerSession?.app_id.toLowerCase() === audioTarget.app_id.toLowerCase()));

  // Dynamic live OBS Studio state feedback for OBS action keys
  const obsAction =
    binding?.action.type === "obs_action" ? binding.action.command : null;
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
      case "stop_record": {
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
      }
      case "toggle_record_pause": {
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
      }
      case "toggle_stream":
      case "start_stream":
      case "stop_stream": {
        if (obsStatus.streaming) {
          obsStateDanger = true;
          obsPulseDot = true;
          obsBadgeText = "LIVE";
          obsBadgeTone = "red";
          obsDynamicLabel = formatDurationCompact(obsStatus.stream_seconds);
        }
        break;
      }
      case "toggle_replay_buffer":
      case "save_replay_buffer": {
        if (obsStatus.replay_buffer_active) {
          obsStateActive = true;
          obsBadgeText = "ON";
          obsBadgeTone = "emerald";
        }
        break;
      }
      case "toggle_virtual_cam": {
        if (obsStatus.virtual_cam_active) {
          obsStateActive = true;
          obsBadgeText = "CAM";
          obsBadgeTone = "emerald";
        }
        break;
      }
      case "toggle_studio_mode": {
        if (obsStatus.studio_mode_enabled) {
          obsStateActive = true;
          obsBadgeText = "ON";
          obsBadgeTone = "cyan";
        }
        break;
      }
      case "switch_scene": {
        if (
          obsStatus.current_scene &&
          obsAction.scene_name.trim().toLowerCase() === obsStatus.current_scene.toLowerCase()
        ) {
          obsStateActive = true;
          obsBadgeText = "LIVE";
          obsBadgeTone = "cyan";
        }
        break;
      }
      case "set_preview_scene": {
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
      }
      case "toggle_input_mute":
      case "set_input_mute": {
        const inputKey = obsAction.input_name.trim();
        const muted = obsStatus.muted_inputs[inputKey];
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
        const sceneKey = obsAction.scene_name.trim();
        const itemMap = obsStatus.scene_items_enabled[sceneKey];
        const enabled = itemMap?.[obsAction.item_name.trim()];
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
        const srcKey = obsAction.source_name.trim();
        const filterMap = obsStatus.filters_enabled[srcKey];
        const enabled = filterMap?.[obsAction.filter_name.trim()];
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

  const isAnyLatchedDanger = isLatchedMute || obsStateDanger;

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
    : (isCycleMixerAction && selectedMixerSession) || isSelectMixerMatched
    ? "#10b981"
    : binding?.accent_color ?? "#334155";

  const effectiveAccent = isLight ? toLightSafeColor(rawAccent) : rawAccent;

  const darkBg = isNumLockReserved
    ? deckActive
      ? "#11252a"
      : "#161922"
    : isAutoBack
    ? "#24221b"
    : isAnyLatchedDanger
    ? "#3b131e"
    : obsStatePaused
    ? "#2f2210"
    : binding?.bg_color ?? "#131722";

  const tileBackground = isLight
    ? isAnyLatchedDanger
      ? "linear-gradient(155deg, rgba(255, 228, 234, 0.95) 0%, rgba(254, 205, 215, 0.88) 100%)"
      : obsStatePaused
      ? "linear-gradient(155deg, rgba(255, 247, 224, 0.95) 0%, rgba(254, 234, 184, 0.88) 100%)"
      : obsStateActive
      ? "linear-gradient(155deg, rgba(232, 253, 245, 0.95) 0%, rgba(209, 250, 229, 0.85) 100%)"
      : isNumLockReserved && deckActive
      ? "linear-gradient(155deg, rgba(226, 251, 255, 0.94) 0%, rgba(207, 244, 252, 0.84) 100%)"
      : isAutoBack
      ? "linear-gradient(155deg, rgba(255, 249, 230, 0.95) 0%, rgba(254, 239, 199, 0.86) 100%)"
      : binding || isNumLockReserved
      ? "linear-gradient(155deg, rgba(255, 255, 255, 0.92) 0%, rgba(241, 246, 255, 0.78) 100%)"
      : "rgba(255, 255, 255, 0.46)"
    : `radial-gradient(120% 95% at 50% 10%, ${effectiveAccent}26 0%, ${darkBg} 68%)`;

  const tileBorderColor = isOver
    ? "#0284c7"
    : isSelected && !compact
    ? effectiveAccent
    : isAnyLatchedDanger
    ? isLight
      ? "#e11d48"
      : "#ef4444"
    : obsStatePaused
    ? "#f59e0b"
    : obsStateActive
    ? effectiveAccent
    : isPressed
    ? effectiveAccent
    : isLight
    ? binding || isNumLockReserved || isAutoBack
      ? "rgba(255, 255, 255, 0.92)"
      : "rgba(100, 116, 139, 0.35)"
    : `${effectiveAccent}42`;

  const gridStyle: CSSProperties = {
    ...(layoutCell === null
      ? {}
      : layoutCell
      ? {
          gridColumn: `${layoutCell.colStart} / span ${layoutCell.colSpan}`,
          gridRow: `${layoutCell.rowStart} / span ${layoutCell.rowSpan}`,
        }
      : {
          gridColumn: `${spec.colStart} / span ${spec.colSpan}`,
          gridRow: `${spec.rowStart} / span ${spec.rowSpan}`,
        }),
    background: tileBackground,
    borderColor: tileBorderColor,
    ["--key-glow" as string]: isLight ? `${effectiveAccent}45` : `${effectiveAccent}80`,
  };

  const compactIconSize = Math.max(13, Math.round(18 * hudScale));
  const compactLabelPx = Math.max(8, Math.round(10 * hudScale));
  const compactCapPx = Math.max(8, Math.round(9 * hudScale));

  const resolvedLabelColor = isLight
    ? isAnyLatchedDanger
      ? "#9f1239"
      : "#0f172a"
    : isAnyLatchedDanger
    ? "#ffe4e6"
    : binding?.text_color || "#f4f4f5";

  const hasContent = Boolean(binding || isNumLockReserved || isAutoBack);
  const isObsMutedKey =
    (obsAction?.op === "toggle_input_mute" || obsAction?.op === "set_input_mute") && obsStateDanger;

  const obsBadgeClass =
    obsBadgeTone === "red"
      ? isLight
        ? "bg-rose-600 text-white nd-keep-white"
        : "bg-rose-500/90 text-white shadow-[0_0_8px_rgba(244,63,94,0.6)]"
      : obsBadgeTone === "amber"
      ? isLight
        ? "bg-amber-500 text-slate-950"
        : "bg-amber-500/90 text-slate-950"
      : obsBadgeTone === "cyan"
      ? isLight
        ? "bg-cyan-600 text-white nd-keep-white"
        : "bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/50"
      : obsBadgeTone === "zinc"
      ? isLight
        ? "bg-slate-400/30 text-slate-600"
        : "bg-zinc-700/70 text-zinc-400"
      : isLight
      ? "bg-emerald-600/20 text-emerald-800"
      : "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/40";

  return (
    <button
      ref={setRefs}
      type="button"
      style={gridStyle}
      onClick={onSelect}
      onDoubleClick={onDoubleClick}
      onMouseDown={
        onPressDown
          ? (e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              e.stopPropagation();
              onPressDown();
            }
          : undefined
      }
      onContextMenu={onContextMenu}
      {...(canDrag ? listeners : {})}
      {...(canDrag ? attributes : {})}
      className={[
        "deck-keycap group relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-xl border text-center outline-none",
        !compact ? "nd-deck-tile-studio" : "",
        hasContent ? (isLight ? "nd-glass-tile" : "nd-oled-tile") : "deck-keycap-empty",
        compact ? "p-1.5" : "p-2",
        onPressDown ? "cursor-pointer active:scale-95" : compact && !deckActive && !isNumLockReserved ? "cursor-not-allowed" : "",
        isAnyLatchedDanger && !isPressed ? "deck-keycap-latched" : "",
        compact && !deckActive && !isNumLockReserved
          ? "opacity-40"
          : obsStateDimmed && !isPressed
          ? "opacity-70"
          : isDragging
          ? "opacity-40"
          : "opacity-100",
        isPressed ? "deck-keycap-pressed" : "",
        isSelected && !compact ? "ring-2 ring-sky-400/80 ring-offset-2 ring-offset-[#0c0e14]" : "",
        isOver ? "scale-[1.02] ring-2 ring-cyan-400" : "",
        !hasContent ? "border-dashed border-zinc-700/70 hover:border-zinc-500/80" : "",
      ].join(" ")}
    >
      {/* Animated press ripple (subtle & clean so it never obscures the icon!) */}
      {pulseSeq > 0 && (
        <span
          key={pulseSeq}
          style={{
            borderColor: effectiveAccent,
            background: isLight
              ? `radial-gradient(circle, ${effectiveAccent}24 0%, transparent 72%)`
              : `radial-gradient(circle, ${effectiveAccent}42 0%, transparent 72%)`,
          }}
          className="deck-key-ripple pointer-events-none absolute inset-1 rounded-lg border-2"
        />
      )}

      {/* Top-left physical keycap engraving (standard Numpad or custom mapped key) */}
      <span
        style={{
          ...(compact ? { fontSize: `${compactCapPx}px` } : {}),
          color: isCustomTrigger
            ? isLight
              ? "#0369a1"
              : "#38bdf8"
            : isLight
            ? "#64748b"
            : "rgba(161, 161, 170, 0.78)",
        }}
        className={`pointer-events-none absolute font-mono font-semibold uppercase tracking-wider ${
          compact ? "left-1.5 top-1" : "nd-tile-cap left-2 top-1.5"
        }`}
      >
        {triggerCapOverride ?? spec.shortCap}
      </span>

      {/* Top-right live LED indicator for NumLock, Latched Mute, Folder, or Multi-Action */}
      {isNumLockReserved && (
        <span
          className={`pointer-events-none absolute right-2 top-2 h-2 w-2 rounded-full transition-all ${
            deckActive
              ? isLight
                ? "bg-cyan-600 shadow-[0_0_8px_rgba(8,145,178,0.65)]"
                : "bg-cyan-400 shadow-[0_0_8px_#22d3ee]"
              : isLight
              ? "bg-slate-400"
              : "bg-zinc-600"
          }`}
          title={numlockOn ? "NumLock LED ON" : "NumLock LED OFF"}
        />
      )}

      {!isNumLockReserved && isLatchedMute && (
        <span className="pointer-events-none absolute right-2 top-2 flex h-2 w-2">
          <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500 shadow-[0_0_8px_#f43f5e]" />
        </span>
      )}

      {!isNumLockReserved && !isLatchedMute && binding?.action.type === "open_folder" && (
        <span
          className={`pointer-events-none absolute right-1.5 top-1.5 rounded px-1 py-0.5 text-[8px] font-bold uppercase ${
            isLight
              ? "bg-amber-500/15 text-amber-800"
              : "bg-amber-400/15 text-amber-300"
          }`}
        >
          DIR
        </span>
      )}

      {!isNumLockReserved && !isLatchedMute && binding?.action.type === "multi_action" && (
        <span
          className={`pointer-events-none absolute right-1.5 top-1.5 rounded px-1 py-0.5 text-[8px] font-bold uppercase ${
            isLight
              ? "bg-fuchsia-500/15 text-fuchsia-800"
              : "bg-fuchsia-400/15 text-fuchsia-300"
          }`}
        >
          ×{binding.action.steps.length}
        </span>
      )}

      {/* Top-right live OBS Studio status pill (REC / LIVE / PAUSE / PRV / ON / OFF / MUTED) */}
      {!isNumLockReserved && !isLatchedMute && obsBadgeText && (
        <span
          className={`pointer-events-none absolute right-1.5 top-1.5 flex items-center gap-1 rounded px-1 py-0.5 font-mono text-[8px] font-bold uppercase leading-none tracking-tight ${obsBadgeClass}`}
        >
          {obsPulseDot && (
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
          )}
          <span>{obsBadgeText}</span>
        </span>
      )}

      {/* Top-right subtle OBS emblem badge on OBS buttons when using a custom/non-OBS main icon */}
      {!isNumLockReserved &&
        !isLatchedMute &&
        !obsBadgeText &&
        binding?.action.type === "obs_action" &&
        !(
          binding.icon.kind === "lucide" &&
          (binding.icon.name === "ObsStudio" || binding.icon.name === "ObsStudioSolid")
        ) && (
          <span
            title="OBS Studio"
            className={`pointer-events-none absolute right-1.5 top-1.5 flex items-center justify-center rounded-full p-0.5 ${
              isLight ? "bg-slate-900/10 text-slate-700" : "bg-black/45 text-zinc-200"
            }`}
          >
            <ObsIcon size={compact ? 9 : 11} />
          </span>
        )}

      {/* Top-right real App Icon badge on Volume/Mute keys when controlling a specific Mixer App */}
      {!isNumLockReserved &&
        !isLatchedMute &&
        isOutputAudioAction &&
        effectiveAudioSession &&
        binding?.icon.kind !== "image" && (
          <span
            title={effectiveAudioSession.display_name}
            className={`pointer-events-none absolute right-1.5 top-1.5 flex items-center justify-center rounded-md p-0.5 ${
              isLight ? "bg-emerald-500/15 ring-1 ring-emerald-600/30" : "bg-black/45 ring-1 ring-emerald-400/45"
            }`}
          >
            {effectiveAudioSession.icon_data_url ? (
              <img
                src={effectiveAudioSession.icon_data_url}
                alt={effectiveAudioSession.display_name}
                className={`${compact ? "h-3 w-3" : "h-3.5 w-3.5"} rounded-sm object-contain`}
                draggable={false}
              />
            ) : (
              <AppWindow size={compact ? 10 : 12} className="text-emerald-400" />
            )}
          </span>
        )}

      {/* Top-right live % badge for Cycle Mixer Target key */}
      {!isNumLockReserved && !isLatchedMute && isCycleMixerAction && (
        <span
          className={`pointer-events-none absolute right-1.5 top-1.5 rounded px-1 py-0.5 font-mono text-[8px] font-bold tabular-nums ${
            selectedMixerSession
              ? isLight
                ? "bg-emerald-600/15 text-emerald-800"
                : "bg-emerald-400/20 text-emerald-200"
              : isLight
              ? "bg-sky-600/15 text-sky-800"
              : "bg-sky-400/20 text-sky-200"
          }`}
        >
          {selectedMixerSession
            ? selectedMixerSession.muted
              ? "MUTE"
              : `${selectedMixerSession.volume}%`
            : speakerMuted
            ? "MUTE"
            : `${speakerVolume}%`}
        </span>
      )}

      {/* Top-right active indicator dot for Select Mixer Target key */}
      {!isNumLockReserved && !isLatchedMute && isSelectMixerMatched && (
        <span className="pointer-events-none absolute right-2 top-2 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
      )}

      {/* Center Content */}
      {isNumLockReserved ? (
        <div className="flex flex-col items-center gap-0.5 pt-2.5">
          <span
            style={compact ? { fontSize: `${compactCapPx}px` } : undefined}
            className={`nd-tile-pill rounded-full px-2 py-0.5 font-mono font-bold tracking-wide ${
              compact ? "" : "text-[10px]"
            } ${
              deckActive
                ? isLight
                  ? "bg-cyan-600/15 text-cyan-800"
                  : "bg-cyan-400/20 text-cyan-300"
                : isLight
                ? "bg-slate-900/10 text-slate-600"
                : "bg-zinc-800 text-zinc-400"
            }`}
          >
            {deckActive ? "DECK ON" : "NUMPAD"}
          </span>
          {!compact && (
            <span
              className="nd-tile-sublabel text-[10px]"
              style={{ color: isLight ? "#475569" : "#71717a" }}
            >
              LED {numlockOn ? "ON" : "OFF"}
            </span>
          )}
        </div>
      ) : isAutoBack ? (
        <div className="flex flex-col items-center gap-1 pt-1">
          <CornerUpLeft
            size={compact ? compactIconSize : 22}
            style={{ color: effectiveAccent }}
          />
          <span
            style={{
              ...(compact ? { fontSize: `${compactLabelPx}px` } : {}),
              color: isLight ? "#92400e" : "#fef3c7",
            }}
            className={`max-w-full truncate font-semibold ${
              compact ? "" : "text-[11px]"
            }`}
          >
            {t(lang, "back")}
          </span>
        </div>
      ) : binding ? (
        <div className="flex w-full flex-col items-center justify-center gap-0.5 pt-2">
          <span className={compact ? "contents" : "nd-tile-icon inline-flex items-center justify-center"}>
          {isMicMuteAction && micMuted ? (
            <MicOff
              size={compact ? compactIconSize : 25}
              style={{ color: isLight ? "#e11d48" : "#fb7185" }}
            />
          ) : isObsMutedKey &&
            binding.icon.kind === "lucide" &&
            (binding.icon.name === "Mic" || binding.icon.name === "Volume2") ? (
            binding.icon.name === "Mic" ? (
              <MicOff
                size={compact ? compactIconSize : 25}
                style={{ color: isLight ? "#e11d48" : "#fb7185" }}
              />
            ) : (
              <VolumeX
                size={compact ? compactIconSize : 25}
                style={{ color: isLight ? "#e11d48" : "#fb7185" }}
              />
            )
          ) : isObsMutedKey &&
            binding.icon.kind !== "lucide" ? (
            <MicOff
              size={compact ? compactIconSize : 25}
              style={{ color: isLight ? "#e11d48" : "#fb7185" }}
            />
          ) : isSpeakerMuteAction && effectiveOutputMuted ? (
            <VolumeX
              size={compact ? compactIconSize : 25}
              style={{ color: isLight ? "#e11d48" : "#fb7185" }}
            />
          ) : isCycleMixerAction && selectedMixerSession ? (
            selectedMixerSession.icon_data_url ? (
              <img
                src={selectedMixerSession.icon_data_url}
                alt={selectedMixerSession.display_name}
                style={{
                  width: compact ? compactIconSize : 26,
                  height: compact ? compactIconSize : 26,
                }}
                className={`rounded-md object-contain ${
                  selectedMixerSession.muted ? "opacity-50 grayscale" : ""
                }`}
                draggable={false}
              />
            ) : (
              <AppWindow
                size={compact ? compactIconSize : 25}
                style={{ color: effectiveAccent }}
              />
            )
          ) : isSelectMixerAction &&
            effectiveAudioSession?.icon_data_url &&
            binding.icon.kind !== "image" ? (
            <img
              src={effectiveAudioSession.icon_data_url}
              alt={effectiveAudioSession.display_name}
              style={{
                width: compact ? compactIconSize : 26,
                height: compact ? compactIconSize : 26,
              }}
              className="rounded-md object-contain"
              draggable={false}
            />
          ) : (
            <KeyIconView
              icon={binding.icon}
              color={effectiveAccent}
              size={compact ? compactIconSize : 25}
            />
          )}
          </span>

          {binding.show_label && (
            <span
              className={`max-w-full truncate px-1 font-semibold leading-tight ${
                compact ? "" : "nd-tile-label"
              }`}
              style={{
                color: resolvedLabelColor,
                ...(compact ? { fontSize: `${compactLabelPx}px` } : {}),
              }}
            >
              {isMicMuteAction
                ? micMuted
                  ? t(lang, "micMuted")
                  : binding.label || t(lang, "micLive")
                : isSpeakerMuteAction && effectiveOutputMuted
                ? effectiveAudioSession
                  ? `${effectiveAudioSession.display_name} ✕`
                  : t(lang, "speakerMuted")
                : isCycleMixerAction
                ? selectedMixerSession
                  ? selectedMixerSession.display_name
                  : binding.label || "Master"
                : obsDynamicLabel
                ? obsDynamicLabel
                : binding.label}
            </span>
          )}
        </div>
      ) : (
        <span
          className={`font-medium transition-colors ${
            compact ? "text-[9px]" : "text-[11px]"
          }`}
          style={{ color: isLight ? "#64748b" : "#52525b" }}
        >
          {compact ? "—" : "+"}
        </span>
      )}

      {/* Bottom crisp accent bar */}
      {(binding || isAutoBack || (isNumLockReserved && deckActive) || isPressed) && (
        <span
          className={`pointer-events-none absolute bottom-0 rounded-full transition-all duration-100 ${
            isPressed || isAnyLatchedDanger || obsStateActive || obsStatePaused
              ? "left-1.5 right-1.5 h-[3px] opacity-100"
              : "left-3 right-3 h-[2px] opacity-80"
          }`}
          style={{
            backgroundColor: effectiveAccent,
            boxShadow:
              (isPressed || isAnyLatchedDanger || obsStateActive || obsStatePaused) && !isLight
                ? `0 0 12px ${effectiveAccent}`
                : undefined,
          }}
        />
      )}
    </button>
  );
}

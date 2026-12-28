import { getCurrentWindow } from "@tauri-apps/api/window";
import { Droplet, Lock, LockOpen, Maximize2, Minus, Pin, PinOff, Smartphone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DeckKeyTile } from "../components/DeckKeyTile";
import { NowPlayingBar } from "../components/NowPlayingBar";
import { ObsIcon } from "../components/ObsIcon";
import { VolumeMeterBar } from "../components/VolumeMeterBar";
import { formatDurationCompact } from "../lib/obsStatus";
import {
  FUNCTION_ROW_NAV_KEYS,
  FUNCTION_ROW_TOP_KEYS,
  getSlotTriggerCap,
  inferDeckVisualLayout,
  isNumLockSlotFree,
  NUMPAD_KEY_MAP,
  NUMPAD_LAYOUT,
  QWERTY_LEFT_LAYOUT,
  type GridCellPlacement,
} from "../lib/numpadLayout";
import { tauriApi } from "../lib/tauriApi";
import { useThemeSync } from "../lib/useThemeSync";
import {
  getActiveContainerBindings,
  getActiveProfile,
  useDeckStore,
} from "../store/useDeckStore";
import type { NumpadKey } from "../types/deck";

const MIN_SCALE = 0.75;
const MAX_SCALE = 1.65;
const BASE_W = 320;
const BASE_H = 462;
const MIN_W = 230;
const MAX_W = 660;
const MIN_H = 300;
const MAX_H = 860;

type ResizeDir = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

function clampScale(val: number): number {
  return Math.round(Math.max(MIN_SCALE, Math.min(MAX_SCALE, val)) * 100) / 100;
}

function clamp(val: number, min: number, max: number): number {
  return Math.round(Math.max(min, Math.min(max, val)));
}

export function HudApp() {
  const init = useDeckStore((s) => s.init);
  const snapshot = useDeckStore((s) => s.snapshot);
  const applySnapshot = useDeckStore((s) => s.applySnapshot);
  const pressedKeys = useDeckStore((s) => s.pressedKeys);
  const pulseSeq = useDeckStore((s) => s.pulseSeq);

  const [liveDims, setLiveDims] = useState<{ w: number; h: number } | null>(null);
  const [opacityOpen, setOpacityOpen] = useState(false);
  const [liveOpacity, setLiveOpacity] = useState<number | null>(null);
  const opacityTimerRef = useRef<number | null>(null);

  const dragRef = useRef<{
    startScreenX: number;
    startScreenY: number;
    startPhysX: number;
    startPhysY: number;
    dpr: number;
    moved: boolean;
    latestX: number;
    latestY: number;
    rafId: number | null;
  } | null>(null);

  const resizeRef = useRef<{
    dir: ResizeDir;
    startScreenX: number;
    startScreenY: number;
    startW: number;
    startH: number;
    startPhysX: number;
    startPhysY: number;
    dpr: number;
    latest: { x: number | null; y: number | null; w: number; h: number };
    rafId: number | null;
  } | null>(null);

  useThemeSync(snapshot?.config.settings.theme);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    init().then((fn) => {
      cleanup = fn;
    });
    return () => {
      cleanup?.();
    };
  }, [init]);

  if (!snapshot) return null;

  const lang = snapshot.config.settings.language;
  const profile = getActiveProfile(snapshot);
  const bindings = getActiveContainerBindings(snapshot);
  const inFolder = snapshot.folder_breadcrumbs.length > 0;
  const numLockFree = isNumLockSlotFree(snapshot.config.settings);
  const visualLayout = inferDeckVisualLayout(snapshot.config.settings);
  const hudCfg = snapshot.config.settings.hud;
  const isMinimized = hudCfg.mode === "pinned" && hudCfg.minimized;

  const savedScale = clampScale(hudCfg.scale ?? 1.0);
  const savedW = clamp(hudCfg.width ?? Math.round(BASE_W * savedScale), MIN_W, MAX_W);
  const savedH = clamp(hudCfg.height ?? Math.round(BASE_H * savedScale), MIN_H, MAX_H);
  const currentW = liveDims?.w ?? savedW;
  const currentH = liveDims?.h ?? savedH;
  const visualScale = clampScale(Math.min(currentW / BASE_W, currentH / BASE_H));
  const effectiveOpacity = Math.max(0.1, Math.min(1, liveOpacity ?? hudCfg.opacity));
  const isAlwaysOnTop = hudCfg.always_on_top ?? true;

  const commitOpacity = (nextVal: number) => {
    if (opacityTimerRef.current) {
      window.clearTimeout(opacityTimerRef.current);
      opacityTimerRef.current = null;
    }
    const clamped = Math.round(Math.max(0.1, Math.min(1, nextVal)) * 100) / 100;
    setLiveOpacity(null);
    tauriApi.setHudOpacity(clamped).catch(() => {});
  };

  const previewAndSaveOpacity = (nextVal: number) => {
    const clamped = Math.round(Math.max(0.1, Math.min(1, nextVal)) * 100) / 100;
    setLiveOpacity(clamped);
    if (opacityTimerRef.current) window.clearTimeout(opacityTimerRef.current);
    opacityTimerRef.current = window.setTimeout(() => {
      opacityTimerRef.current = null;
      setLiveOpacity(null);
      tauriApi.setHudOpacity(clamped).catch(() => {});
    }, 120);
  };

  const handleHeaderWheel = (e: React.WheelEvent) => {
    if (!e.ctrlKey || hudCfg.click_through) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.05 : -0.05;
    commitOpacity(effectiveOpacity + delta);
  };

  // Pure Win32 SetWindowPos pointer-capture drag — zero WM_NCLBUTTONDOWN focus/click-through quirks!
  const handleDragPointerDown = async (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || hudCfg.click_through) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    const win = getCurrentWindow();
    const [pos, dpr] = await Promise.all([
      win.outerPosition().catch(() => ({ x: hudCfg.x ?? 100, y: hudCfg.y ?? 100 })),
      win.scaleFactor().catch(() => window.devicePixelRatio || 1),
    ]);

    dragRef.current = {
      startScreenX: e.screenX,
      startScreenY: e.screenY,
      startPhysX: pos.x,
      startPhysY: pos.y,
      dpr,
      moved: false,
      latestX: pos.x,
      latestY: pos.y,
      rafId: null,
    };
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st) return;
    const dx = e.screenX - st.startScreenX;
    const dy = e.screenY - st.startScreenY;
    if (!st.moved && Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
    st.moved = true;
    const nextX = Math.round(st.startPhysX + dx * st.dpr);
    const nextY = Math.round(st.startPhysY + dy * st.dpr);
    if (nextX === st.latestX && nextY === st.latestY) return;
    st.latestX = nextX;
    st.latestY = nextY;

    if (st.rafId === null) {
      st.rafId = window.requestAnimationFrame(() => {
        if (dragRef.current) {
          dragRef.current.rafId = null;
          tauriApi
            .previewHudPosition(dragRef.current.latestX, dragRef.current.latestY)
            .catch(() => {});
        }
      });
    }
  };

  const handleDragPointerUp = async (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragRef.current;
    if (!st) return;
    if (st.rafId !== null) window.cancelAnimationFrame(st.rafId);
    const { moved, latestX, latestY } = st;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    if (moved) {
      await tauriApi.saveHudPosition(latestX, latestY).catch(() => {});
    }
  };

  const dragHandlers = {
    onPointerDown: handleDragPointerDown,
    onPointerMove: handleDragPointerMove,
    onPointerUp: handleDragPointerUp,
    onPointerCancel: handleDragPointerUp,
  };

  const onLeftPress = (fn: () => void) => ({
    onMouseDown: (e: React.MouseEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      fn();
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        fn();
      }
    },
  });

  const handleCloseOverlay = () => {
    tauriApi.hideHud().catch(() => {});
  };

  const handleMinimizeOverlay = () => {
    tauriApi.setHudMinimized(true).catch(() => {});
  };

  const handleRestoreOverlay = () => {
    tauriApi.setHudMinimized(false).catch(() => {});
  };

  const toggleDeck = () => {
    tauriApi
      .setDeckActive(!snapshot.deck_active)
      .then(applySnapshot)
      .catch(() => {});
  };

  const handleInteractiveTilePress = (key: NumpadKey, isNumLockReserved: boolean) => {
    if (hudCfg.click_through) return;
    if (isNumLockReserved) {
      toggleDeck();
      return;
    }
    if (!snapshot.deck_active) return;
    tauriApi.triggerKey(key).catch(() => {});
  };

  const startEdgeResize = async (dir: ResizeDir, e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || hudCfg.click_through) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);

    const win = getCurrentWindow();
    const [pos, dpr] = await Promise.all([
      win.outerPosition().catch(() => ({ x: hudCfg.x ?? 100, y: hudCfg.y ?? 100 })),
      win.scaleFactor().catch(() => window.devicePixelRatio || 1),
    ]);

    resizeRef.current = {
      dir,
      startScreenX: e.screenX,
      startScreenY: e.screenY,
      startW: currentW,
      startH: currentH,
      startPhysX: pos.x,
      startPhysY: pos.y,
      dpr,
      latest: { x: null, y: null, w: currentW, h: currentH },
      rafId: null,
    };
    setLiveDims({ w: currentW, h: currentH });
  };

  const handleEdgePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = resizeRef.current;
    if (!st) return;

    const dx = e.screenX - st.startScreenX;
    const dy = e.screenY - st.startScreenY;

    let nextW = st.startW;
    let nextH = st.startH;
    let nextX: number | null = null;
    let nextY: number | null = null;
    const movesOrigin = st.dir.includes("w") || st.dir.includes("n");

    if (st.dir.includes("e")) nextW = clamp(st.startW + dx, MIN_W, MAX_W);
    if (st.dir.includes("w")) nextW = clamp(st.startW - dx, MIN_W, MAX_W);
    if (st.dir.includes("s")) nextH = clamp(st.startH + dy, MIN_H, MAX_H);
    if (st.dir.includes("n")) nextH = clamp(st.startH - dy, MIN_H, MAX_H);

    if (movesOrigin) {
      const actualDw = nextW - st.startW;
      const actualDh = nextH - st.startH;
      nextX = st.dir.includes("w")
        ? Math.round(st.startPhysX - actualDw * st.dpr)
        : st.startPhysX;
      nextY = st.dir.includes("n")
        ? Math.round(st.startPhysY - actualDh * st.dpr)
        : st.startPhysY;
    }

    if (
      nextW === st.latest.w &&
      nextH === st.latest.h &&
      nextX === st.latest.x &&
      nextY === st.latest.y
    ) {
      return;
    }

    st.latest = { x: nextX, y: nextY, w: nextW, h: nextH };
    setLiveDims({ w: nextW, h: nextH });

    if (st.rafId === null) {
      st.rafId = window.requestAnimationFrame(() => {
        if (resizeRef.current) {
          resizeRef.current.rafId = null;
          const { x, y, w, h } = resizeRef.current.latest;
          tauriApi.previewHudBounds(x, y, w, h).catch(() => {});
        }
      });
    }
  };

  const handleEdgePointerUp = async (e: React.PointerEvent<HTMLDivElement>) => {
    const st = resizeRef.current;
    if (!st) return;
    if (st.rafId !== null) window.cancelAnimationFrame(st.rafId);
    const { x, y, w, h } = st.latest;
    resizeRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore
    }
    setLiveDims(null);
    await tauriApi.setHudBounds(x, y, w, h);
  };

  const edgeHandlers = (dir: ResizeDir) => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => startEdgeResize(dir, e),
    onPointerMove: handleEdgePointerMove,
    onPointerUp: handleEdgePointerUp,
    onPointerCancel: handleEdgePointerUp,
  });

  // Compact Minimized Floating Pill Bar (full-bleed, zero alpha=0 dead-zone!)
  if (isMinimized) {
    const activeMixerSession = snapshot.selected_audio_app
      ? snapshot.audio_sessions.find(
          (s) => s.app_id.toLowerCase() === snapshot.selected_audio_app?.toLowerCase()
        ) ?? null
      : null;

    return (
      <div
        style={{ opacity: effectiveOpacity }}
        onWheel={handleHeaderWheel}
        className="flex h-full w-full items-center justify-center bg-transparent p-0.5"
      >
        <div className="hud-glass flex h-full w-full items-center justify-between gap-2 rounded-full border border-white/15 px-3 text-zinc-100">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              {...onLeftPress(toggleDeck)}
              title={
                snapshot.deck_active
                  ? lang === "en"
                    ? "Deck Active (click to pause)"
                    : "Deck Aktif (klik untuk matikan)"
                  : lang === "en"
                  ? "Typing Mode (click to activate Deck)"
                  : "Ketik Normal (klik untuk aktifkan Deck)"
              }
              className={`h-2.5 w-2.5 shrink-0 rounded-full transition-all ${
                !snapshot.deck_active
                  ? "bg-zinc-500 hover:bg-zinc-300"
                  : snapshot.keyboard_paused_by_mobile
                  ? "bg-amber-400 shadow-[0_0_9px_#fbbf24]"
                  : "bg-emerald-400 shadow-[0_0_9px_#34d399]"
              }`}
            />
            <div
              {...dragHandlers}
              className="flex min-w-0 flex-1 cursor-move items-center gap-1.5 py-1"
            >
              <span className="truncate text-[11px] font-bold tracking-tight text-white">
                {profile?.name ?? "NumDeck"}
              </span>
              <span className="truncate font-mono text-[10px] text-zinc-400">
                {inFolder
                  ? `/ ${snapshot.folder_breadcrumbs[snapshot.folder_breadcrumbs.length - 1].name}`
                  : `· P${snapshot.active_page_index + 1}`}
              </span>
              {activeMixerSession && (
                <span
                  title={`${activeMixerSession.display_name} · ${
                    activeMixerSession.muted ? "MUTE" : `${activeMixerSession.volume}%`
                  }`}
                  className="ml-0.5 flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold text-emerald-200"
                >
                  {activeMixerSession.icon_data_url && (
                    <img
                      src={activeMixerSession.icon_data_url}
                      alt={activeMixerSession.display_name}
                      className="h-3 w-3 rounded-sm object-contain"
                      draggable={false}
                    />
                  )}
                  <span className="font-mono">
                    {activeMixerSession.muted ? "M" : `${activeMixerSession.volume}%`}
                  </span>
                </span>
              )}
              {snapshot.obs_status?.connected &&
                (snapshot.obs_status.streaming || snapshot.obs_status.recording) && (
                  <span
                    className={`ml-0.5 flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold ${
                      snapshot.obs_status.recording && snapshot.obs_status.recording_paused
                        ? "bg-amber-500/25 text-amber-200"
                        : "bg-rose-500/25 text-rose-200"
                    }`}
                  >
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
                    <span>
                      {snapshot.obs_status.streaming
                        ? `LIVE ${formatDurationCompact(snapshot.obs_status.stream_seconds)}`
                        : `${snapshot.obs_status.recording_paused ? "PAUSE" : "REC"} ${formatDurationCompact(
                            snapshot.obs_status.record_seconds
                          )}`}
                    </span>
                  </span>
                )}
              {snapshot.mobile_status?.running &&
                snapshot.mobile_status.connected_clients > 0 && (
                  <span
                    title={
                      lang === "en"
                        ? `Phone connected (${snapshot.mobile_status.connected_clients})`
                        : `HP tersambung (${snapshot.mobile_status.connected_clients})`
                    }
                    className="ml-0.5 flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold text-emerald-300"
                  >
                    <Smartphone size={9} />
                    <span>{snapshot.mobile_status.connected_clients}</span>
                  </span>
                )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {hudCfg.click_through ? (
              <button
                type="button"
                {...onLeftPress(() => tauriApi.setHudClickThrough(false).catch(() => {}))}
                title={
                  lang === "en"
                    ? "Click to unlock Overlay HUD"
                    : "Klik untuk membuka kunci Overlay HUD"
                }
                className="group flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300 transition-all hover:border-cyan-400/60 hover:bg-cyan-500/25 hover:text-cyan-200"
              >
                <Lock size={10} className="group-hover:hidden" />
                <LockOpen size={10} className="hidden group-hover:block" />
                <span>{lang === "en" ? "Unlock" : "Buka"}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  title={
                    isAlwaysOnTop
                      ? lang === "en"
                        ? "Always on Top ON (click to allow behind other apps)"
                        : "Selalu di Atas AKTIF (klik agar bisa di belakang aplikasi lain)"
                      : lang === "en"
                      ? "Always on Top OFF (click to pin above all apps)"
                      : "Bisa di Belakang Aplikasi (klik untuk Selalu di Atas)"
                  }
                  {...onLeftPress(() => tauriApi.setHudAlwaysOnTop(!isAlwaysOnTop))}
                  className={`flex h-6 w-6 items-center justify-center rounded-full transition-colors ${
                    isAlwaysOnTop
                      ? "bg-sky-500/20 text-sky-300 hover:bg-sky-500/30"
                      : "text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
                  }`}
                >
                  {isAlwaysOnTop ? <Pin size={11} /> : <PinOff size={11} />}
                </button>
                <button
                  type="button"
                  title={lang === "en" ? "Restore Overlay" : "Pulihkan Overlay"}
                  {...onLeftPress(handleRestoreOverlay)}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-200 transition-colors hover:bg-sky-500/25 hover:text-sky-200"
                >
                  <Maximize2 size={12} />
                </button>
                <button
                  type="button"
                  title={
                    lang === "en"
                      ? "Close Overlay (NumDeck keeps running in Tray)"
                      : "Tutup Overlay (NumDeck tetap aktif di Tray)"
                  }
                  {...onLeftPress(handleCloseOverlay)}
                  className="flex h-6 w-6 items-center justify-center rounded-full text-zinc-200 transition-colors hover:bg-rose-500/30 hover:text-rose-200"
                >
                  <X size={13} />
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Full 4x5 Interactive Numpad Overlay HUD (zero transparent click-through dead-zone)
  const headerPadding = visualScale >= 1.2 ? "px-2.5 py-1.5" : "px-2 py-1";
  const headerIconSize = visualScale >= 1.25 ? 14 : 13;

  return (
    <div
      style={{ opacity: effectiveOpacity }}
      className="relative flex h-full w-full items-center justify-center bg-transparent p-0"
    >
      <div className="hud-glass relative flex h-full w-full flex-col rounded-2xl border border-white/15 px-2.5 pb-2.5 pt-2 text-zinc-100">
        {/* 8-Edge & Corner Border Drag-to-Resize Handles with subtle non-zero alpha hit area */}
        {!hudCfg.click_through && (
          <>
            <div
              {...edgeHandlers("n")}
              className="absolute left-4 right-4 top-0 z-30 h-1.5 cursor-ns-resize rounded-t-2xl bg-[rgba(15,23,42,0.01)] transition-colors hover:bg-sky-400/45"
            />
            <div
              {...edgeHandlers("s")}
              className="absolute bottom-0 left-4 right-4 z-30 h-1.5 cursor-ns-resize rounded-b-2xl bg-[rgba(15,23,42,0.01)] transition-colors hover:bg-sky-400/45"
            />
            <div
              {...edgeHandlers("w")}
              className="absolute bottom-4 left-0 top-4 z-30 w-1.5 cursor-ew-resize rounded-l-2xl bg-[rgba(15,23,42,0.01)] transition-colors hover:bg-sky-400/45"
            />
            <div
              {...edgeHandlers("e")}
              className="absolute bottom-4 right-0 top-4 z-30 w-1.5 cursor-ew-resize rounded-r-2xl bg-[rgba(15,23,42,0.01)] transition-colors hover:bg-sky-400/45"
            />
            <div
              {...edgeHandlers("nw")}
              className="absolute left-0 top-0 z-40 h-3 w-3 cursor-nwse-resize bg-[rgba(15,23,42,0.01)]"
            />
            <div
              {...edgeHandlers("ne")}
              className="absolute right-0 top-0 z-40 h-3 w-3 cursor-nesw-resize bg-[rgba(15,23,42,0.01)]"
            />
            <div
              {...edgeHandlers("sw")}
              className="absolute bottom-0 left-0 z-40 h-3 w-3 cursor-nesw-resize bg-[rgba(15,23,42,0.01)]"
            />
            <div
              {...edgeHandlers("se")}
              title={
                lang === "en"
                  ? "Drag any border or corner to resize overlay"
                  : "Tarik border atau sudut mana saja untuk ubah ukuran"
              }
              className="group absolute bottom-0 right-0 z-40 flex h-3.5 w-3.5 cursor-nwse-resize items-end justify-end bg-[rgba(15,23,42,0.01)] p-0.5"
            >
              <svg
                width="8"
                height="8"
                viewBox="0 0 10 10"
                className="text-zinc-400/75 transition-colors group-hover:text-sky-300"
              >
                <path
                  d="M9 1L1 9M9 5L5 9M9 8.5L8.5 9"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </div>
          </>
        )}

        {/* Top Header Bar: Pure SetWindowPos drag region + Opacity / Lock / Minimize / Close */}
        <div
          onWheel={handleHeaderWheel}
          className={`relative z-20 mb-2 mt-0.5 flex items-center justify-between gap-1.5 rounded-xl bg-white/[0.06] ${headerPadding}`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            <button
              type="button"
              {...onLeftPress(toggleDeck)}
              title={
                snapshot.deck_active
                  ? lang === "en"
                    ? "Deck Active (click to toggle)"
                    : "Deck Aktif (klik untuk toggle)"
                  : lang === "en"
                  ? "Typing Mode (click to toggle)"
                  : "Ketik Normal (klik untuk toggle)"
              }
              className={`h-2.5 w-2.5 shrink-0 rounded-full transition-all ${
                !snapshot.deck_active
                  ? "bg-zinc-500 hover:bg-zinc-300"
                  : snapshot.keyboard_paused_by_mobile
                  ? "bg-amber-400 shadow-[0_0_8px_#fbbf24]"
                  : "bg-emerald-400 shadow-[0_0_8px_#34d399]"
              }`}
            />
            {!snapshot.deck_active && !hudCfg.click_through && (
              <button
                type="button"
                {...onLeftPress(toggleDeck)}
                title={
                  lang === "en"
                    ? "NumDeck is OFF — click to turn ON"
                    : "NumDeck MATI — klik untuk menyalakan"
                }
                className="shrink-0 rounded-full border border-zinc-500/40 bg-zinc-500/20 px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none text-zinc-300 hover:border-emerald-400/50 hover:bg-emerald-500/20 hover:text-emerald-200"
              >
                OFF
              </button>
            )}
            <div
              {...dragHandlers}
              className="flex min-w-0 flex-1 cursor-move items-center gap-1 py-0.5"
            >
              <span
                style={{
                  fontSize: `${Math.max(10, Math.round(11 * Math.min(visualScale, 1.3)))}px`,
                }}
                className="truncate font-bold tracking-tight text-white"
              >
                {profile?.name ?? "NumDeck"}
              </span>
              <span
                style={{
                  fontSize: `${Math.max(9, Math.round(10 * Math.min(visualScale, 1.25)))}px`,
                }}
                className="truncate font-mono text-zinc-400"
              >
                {liveDims !== null
                  ? `· ${liveDims.w}×${liveDims.h}`
                  : inFolder
                  ? `/ ${snapshot.folder_breadcrumbs[snapshot.folder_breadcrumbs.length - 1].name}`
                  : `· P${snapshot.active_page_index + 1}`}
              </span>
              {snapshot.obs_status?.connected &&
                (snapshot.obs_status.streaming || snapshot.obs_status.recording) &&
                currentW >= 360 && (
                  <span
                    title="OBS Studio Live Status"
                    className={`ml-1 flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none ${
                      snapshot.obs_status.recording && snapshot.obs_status.recording_paused
                        ? "bg-amber-500/25 text-amber-200"
                        : "bg-rose-500/25 text-rose-200"
                    }`}
                  >
                    <ObsIcon size={9} />
                    <span>
                      {snapshot.obs_status.streaming
                        ? formatDurationCompact(snapshot.obs_status.stream_seconds)
                        : formatDurationCompact(snapshot.obs_status.record_seconds)}
                    </span>
                  </span>
                )}
              {snapshot.mobile_status?.running &&
                snapshot.mobile_status.connected_clients > 0 && (
                  <span
                    title={
                      snapshot.keyboard_paused_by_mobile
                        ? lang === "en"
                          ? `Mobile-Only (${snapshot.mobile_status.connected_clients}) — keyboard paused`
                          : `Khusus HP (${snapshot.mobile_status.connected_clients}) — keyboard dimatikan`
                        : lang === "en"
                        ? `Phone connected (${snapshot.mobile_status.connected_clients})`
                        : `HP tersambung (${snapshot.mobile_status.connected_clients})`
                    }
                    className={`ml-1 flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none ${
                      snapshot.keyboard_paused_by_mobile
                        ? "bg-amber-500/20 text-amber-200"
                        : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    <Smartphone size={9} />
                    <span>
                      {snapshot.mobile_status.connected_clients}
                      {snapshot.keyboard_paused_by_mobile && currentW >= 320 ? " · KB OFF" : ""}
                    </span>
                  </span>
                )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {hudCfg.click_through ? (
              <button
                type="button"
                {...onLeftPress(() => tauriApi.setHudClickThrough(false).catch(() => {}))}
                title={
                  lang === "en"
                    ? "Overlay Click-Through Locked — click here to Unlock"
                    : "Klik-Tembus Terkunci — klik di sini untuk Buka Kunci"
                }
                className="group flex items-center gap-1 rounded-md border border-amber-500/45 bg-amber-500/20 px-2 py-1 text-[10px] font-bold text-amber-300 transition-all hover:border-cyan-400/60 hover:bg-cyan-500/25 hover:text-cyan-200"
              >
                <Lock size={11} className="group-hover:hidden" />
                <LockOpen size={11} className="hidden group-hover:block" />
                <span className="group-hover:hidden">LOCK</span>
                <span className="hidden group-hover:inline">
                  {lang === "en" ? "UNLOCK" : "BUKA"}
                </span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  title={
                    isAlwaysOnTop
                      ? lang === "en"
                        ? "Always on Top ON (click to allow behind other apps)"
                        : "Selalu di Atas AKTIF (klik agar bisa di belakang aplikasi lain)"
                      : lang === "en"
                      ? "Always on Top OFF — sits behind active apps (click to pin on top)"
                      : "Bisa di Belakang Aplikasi Lain (klik untuk Selalu di Atas)"
                  }
                  {...onLeftPress(() => tauriApi.setHudAlwaysOnTop(!isAlwaysOnTop))}
                  className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                    isAlwaysOnTop
                      ? "bg-sky-500/20 text-sky-300 hover:bg-sky-500/30"
                      : "text-zinc-400 hover:bg-white/10 hover:text-zinc-200"
                  }`}
                >
                  {isAlwaysOnTop ? (
                    <Pin size={headerIconSize - 1} />
                  ) : (
                    <PinOff size={headerIconSize - 1} />
                  )}
                </button>
                <button
                  type="button"
                  title={
                    lang === "en"
                      ? `Adjust Overlay Opacity (${Math.round(effectiveOpacity * 100)}%)`
                      : `Atur Transparansi / Opacity Overlay (${Math.round(effectiveOpacity * 100)}%)`
                  }
                  {...onLeftPress(() => setOpacityOpen((v) => !v))}
                  className={`flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                    opacityOpen
                      ? "bg-sky-500/25 text-sky-300"
                      : "text-zinc-400 hover:bg-white/10 hover:text-sky-300"
                  }`}
                >
                  <Droplet size={headerIconSize - 1} />
                </button>
                <button
                  type="button"
                  title={lang === "en" ? "Lock Click-Through" : "Kunci Klik-Tembus"}
                  {...onLeftPress(() => {
                    setOpacityOpen(false);
                    tauriApi.setHudClickThrough(true);
                  })}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-white/10 hover:text-cyan-300"
                >
                  <Lock size={headerIconSize - 1} />
                </button>
                <button
                  type="button"
                  title={lang === "en" ? "Minimize to Compact Bar" : "Minimize ke Bar Ringkas"}
                  {...onLeftPress(handleMinimizeOverlay)}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-200 transition-colors hover:bg-amber-500/25 hover:text-amber-200"
                >
                  <Minus size={headerIconSize} />
                </button>
                <button
                  type="button"
                  title={
                    lang === "en"
                      ? "Close Overlay (NumDeck keeps running in Tray)"
                      : "Tutup Overlay (NumDeck tetap aktif di Tray)"
                  }
                  {...onLeftPress(handleCloseOverlay)}
                  className="flex h-6 w-6 items-center justify-center rounded-md text-zinc-200 transition-colors hover:bg-rose-500/30 hover:text-rose-200"
                >
                  <X size={headerIconSize} />
                </button>
              </>
            )}
          </div>
        </div>

        {/* Inline Live Opacity Bar right inside the Overlay HUD */}
        {opacityOpen && !hudCfg.click_through && (
          <div className="relative z-20 mb-2 flex items-center gap-1.5 rounded-xl border border-sky-400/30 bg-white/[0.07] px-2 py-1.5">
            <Droplet size={11} className="shrink-0 text-sky-400" />
            <input
              type="range"
              min={10}
              max={100}
              step={1}
              value={Math.round(effectiveOpacity * 100)}
              onChange={(e) => previewAndSaveOpacity(Number(e.target.value) / 100)}
              onPointerUp={(e) => commitOpacity(Number(e.currentTarget.value) / 100)}
              onMouseUp={(e) => commitOpacity(Number(e.currentTarget.value) / 100)}
              className="h-1.5 min-w-0 flex-1 cursor-pointer accent-sky-400"
            />
            <span className="w-8 shrink-0 text-right font-mono text-[10px] font-bold text-sky-300">
              {Math.round(effectiveOpacity * 100)}%
            </span>
            <div className="flex shrink-0 items-center gap-0.5">
              {[25, 50, 75, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  {...onLeftPress(() => commitOpacity(pct / 100))}
                  className={`rounded px-1 py-0.5 font-mono text-[9px] font-semibold transition-colors ${
                    Math.abs(Math.round(effectiveOpacity * 100) - pct) <= 3
                      ? "bg-sky-500/30 text-sky-200"
                      : "bg-white/5 text-zinc-400 hover:bg-white/15 hover:text-white"
                  }`}
                >
                  {pct}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Compact Live Audio Bar + Per-App Volume Mixer in Overlay HUD */}
        <div className="relative z-50 mb-2">
          <VolumeMeterBar
            volume={snapshot.speaker_volume}
            muted={snapshot.speaker_muted}
            audioSessions={snapshot.audio_sessions}
            selectedAppId={snapshot.selected_audio_app}
            compact
            interactive={!hudCfg.click_through}
            lang={lang}
          />
        </div>

        {/* Live Now Playing Media Bar (auto-hides when nothing is playing) */}
        {snapshot.now_playing && (hudCfg.show_now_playing ?? true) && (
          <div className="relative z-20 mb-2">
            <NowPlayingBar
              nowPlaying={snapshot.now_playing}
              variant="hud"
              interactive={!hudCfg.click_through}
              onMediaCommand={(cmd) => tauriApi.mediaTransport(cmd).catch(() => {})}
            />
          </div>
        )}

        {/* Adaptive Interactive Deck Grid — matches selected keyboard layout & HUD aspect */}
        {(() => {
          const gapPx = Math.max(4, Math.round(6 * visualScale));
          const renderHudTile = (key: NumpadKey, layoutCell?: GridCellPlacement | null) => {
            const spec = NUMPAD_KEY_MAP[key];
            const isNumLockReserved = !numLockFree && key === "NumLock";
            const isAutoBack = inFolder && key === "Divide";
            const cap = getSlotTriggerCap(key, snapshot.config.settings);
            return (
              <DeckKeyTile
                key={key}
                spec={spec}
                layoutCell={layoutCell}
                triggerCapOverride={cap.label}
                isCustomTrigger={cap.isCustom}
                binding={bindings[key]}
                isSelected={false}
                isPressed={Boolean(pressedKeys[key])}
                pulseSeq={pulseSeq[key] ?? 0}
                isNumLockReserved={isNumLockReserved}
                isAutoBack={isAutoBack}
                deckActive={snapshot.deck_active}
                numlockOn={snapshot.numlock_on}
                micMuted={snapshot.mic_muted}
                speakerMuted={snapshot.speaker_muted}
                speakerVolume={snapshot.speaker_volume}
                audioSessions={snapshot.audio_sessions}
                selectedAudioApp={snapshot.selected_audio_app}
                obsStatus={snapshot.obs_status}
                lang={lang}
                compact
                hudScale={visualScale}
                onSelect={() => {}}
                onDoubleClick={() => {}}
                onPressDown={
                  !hudCfg.click_through && (isNumLockReserved || snapshot.deck_active)
                    ? () => handleInteractiveTilePress(key, isNumLockReserved)
                    : undefined
                }
              />
            );
          };

          if (visualLayout.layout === "function_bar") {
            const isWideHud = currentW >= currentH * 1.05;
            if (isWideHud) {
              return (
                <div className="relative z-10 flex flex-1 flex-col" style={{ gap: `${gapPx}px` }}>
                  <div
                    className="grid flex-[2]"
                    style={{
                      gap: `${gapPx}px`,
                      gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
                      gridTemplateRows: "repeat(2, minmax(0, 1fr))",
                    }}
                  >
                    {FUNCTION_ROW_TOP_KEYS.map((key) => renderHudTile(key, null))}
                  </div>
                  <div
                    className="grid flex-1"
                    style={{
                      gap: `${gapPx}px`,
                      gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                      gridTemplateRows: "minmax(0, 1fr)",
                    }}
                  >
                    {FUNCTION_ROW_NAV_KEYS.map((key) => renderHudTile(key, null))}
                  </div>
                </div>
              );
            }
            // Portrait HUD: crisp F1–F4 / F5–F8 / F9–F12 + INS/HOME/PGUP + END/PGDN
            return (
              <div className="relative z-10 flex flex-1 flex-col" style={{ gap: `${gapPx}px` }}>
                <div
                  className="grid flex-[3]"
                  style={{
                    gap: `${gapPx}px`,
                    gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                    gridTemplateRows: "repeat(3, minmax(0, 1fr))",
                  }}
                >
                  {FUNCTION_ROW_TOP_KEYS.map((key) => renderHudTile(key, null))}
                </div>
                <div
                  className="grid flex-1"
                  style={{
                    gap: `${gapPx}px`,
                    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                  }}
                >
                  {FUNCTION_ROW_NAV_KEYS.slice(0, 3).map((key) => renderHudTile(key, null))}
                </div>
                <div
                  className="grid flex-1"
                  style={{
                    gap: `${gapPx}px`,
                    gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                  }}
                >
                  {FUNCTION_ROW_NAV_KEYS.slice(3).map((key) => renderHudTile(key, null))}
                </div>
              </div>
            );
          }

          if (
            visualLayout.layout === "qwerty_left" ||
            visualLayout.layout === "uniform_grid"
          ) {
            return (
              <div
                className="relative z-10 grid flex-1"
                style={{
                  gap: `${gapPx}px`,
                  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                  gridTemplateRows: "repeat(5, minmax(0, 1fr))",
                }}
              >
                {QWERTY_LEFT_LAYOUT.map((cell) => renderHudTile(cell.key, cell))}
              </div>
            );
          }

          return (
            <div
              className="relative z-10 grid flex-1"
              style={{
                gap: `${gapPx}px`,
                gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
                gridTemplateRows: "repeat(5, minmax(0, 1fr))",
              }}
            >
              {NUMPAD_LAYOUT.map((spec) => renderHudTile(spec.key))}
            </div>
          );
        })()}
      </div>
    </div>
  );
}

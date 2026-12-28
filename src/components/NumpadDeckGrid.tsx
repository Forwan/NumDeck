import { ChevronRight, Folder, Home, Play, Copy, ClipboardPaste, Smartphone, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { t } from "../lib/i18n";
import {
  FUNCTION_ROW_NAV_KEYS,
  FUNCTION_ROW_TOP_KEYS,
  getKeyboardSettings,
  getSlotTriggerCap,
  inferDeckVisualLayout,
  isNumLockSlotFree,
  NUMPAD_KEY_MAP,
  NUMPAD_LAYOUT,
  QWERTY_LEFT_LAYOUT,
  type GridCellPlacement,
} from "../lib/numpadLayout";
import { tauriApi } from "../lib/tauriApi";
import {
  getActiveContainerBindings,
  getActiveProfile,
  useDeckStore,
} from "../store/useDeckStore";
import type { NumpadKey } from "../types/deck";
import { DeckKeyTile } from "./DeckKeyTile";
import { VolumeMeterBar } from "./VolumeMeterBar";

export function NumpadDeckGrid() {
  const snapshot = useDeckStore((s) => s.snapshot);
  const selectedKey = useDeckStore((s) => s.selectedKey);
  const pressedKeys = useDeckStore((s) => s.pressedKeys);
  const pulseSeq = useDeckStore((s) => s.pulseSeq);
  const lastPressedKey = useDeckStore((s) => s.lastPressedKey);
  const clipboardBinding = useDeckStore((s) => s.clipboardBinding);
  const setSelectedKey = useDeckStore((s) => s.setSelectedKey);
  const setClipboardBinding = useDeckStore((s) => s.setClipboardBinding);
  const setBinding = useDeckStore((s) => s.setBinding);
  const pushToast = useDeckStore((s) => s.pushToast);

  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    key: NumpadKey;
  } | null>(null);

  useEffect(() => {
    const close = () => setCtxMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);

  if (!snapshot) return null;

  const lang = snapshot.config.settings.language;
  const profile = getActiveProfile(snapshot);
  const bindings = getActiveContainerBindings(snapshot);
  const inFolder = snapshot.folder_breadcrumbs.length > 0;
  const numLockFree = isNumLockSlotFree(snapshot.config.settings);
  const kbSettings = getKeyboardSettings(snapshot.config.settings);
  const visualLayout = inferDeckVisualLayout(snapshot.config.settings);

  const handleTileDoubleClick = async (key: NumpadKey) => {
    if (inFolder && key === "Divide") {
      await tauriApi.exitFolder(false);
      return;
    }
    const b = bindings[key];
    if (b?.action.type === "open_folder" && b.action.folder_id) {
      try {
        await tauriApi.enterFolder(b.action.folder_id);
      } catch (err) {
        pushToast("error", String(err));
      }
    }
  };

  const handleContextMenu = (e: React.MouseEvent, key: NumpadKey) => {
    e.preventDefault();
    if (!numLockFree && key === "NumLock") return;
    if (inFolder && key === "Divide") return;
    setSelectedKey(key);
    setCtxMenu({ x: e.clientX, y: e.clientY, key });
  };

  const ctxBinding = ctxMenu ? bindings[ctxMenu.key] : undefined;

  const renderDeckTile = (
    key: NumpadKey,
    layoutCell?: GridCellPlacement | null
  ) => {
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
        isSelected={selectedKey === key}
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
        onSelect={() => setSelectedKey(key)}
        onDoubleClick={() => handleTileDoubleClick(key)}
        onContextMenu={(e) => handleContextMenu(e, key)}
      />
    );
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-6 py-4">
      {/* Breadcrumb bar when inside a Folder */}
      {inFolder && (
        <div className="mb-3 flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3.5 py-1 text-xs text-amber-200">
          <button
            type="button"
            onClick={() => tauriApi.exitFolder(true)}
            className="flex items-center gap-1 text-amber-300 hover:text-amber-100"
          >
            <Home size={13} />
            <span>
              {profile?.pages[snapshot.active_page_index]?.name ?? t(lang, "rootPage")}
            </span>
          </button>
          {snapshot.folder_breadcrumbs.map((crumb, idx) => (
            <span key={crumb.id} className="flex items-center gap-1.5">
              <ChevronRight size={13} className="text-amber-400/60" />
              <span
                className={
                  idx === snapshot.folder_breadcrumbs.length - 1
                    ? "flex items-center gap-1 font-semibold text-amber-100"
                    : "text-amber-300/80"
                }
              >
                <Folder size={12} />
                {crumb.name}
              </span>
            </span>
          ))}
        </div>
      )}

      {/* Live Audio Indicator Bar + Per-App Volume Mixer + Mic Status above Numpad Deck */}
      <div className="relative z-30 mb-3 flex w-full justify-center">
        <VolumeMeterBar
          volume={snapshot.speaker_volume}
          muted={snapshot.speaker_muted}
          micMuted={snapshot.mic_muted}
          audioSessions={snapshot.audio_sessions}
          selectedAppId={snapshot.selected_audio_app}
          showMic
          lang={lang}
        />
      </div>

      {/* Physical Numpad Hardware Chassis */}
      <div className="deck-chassis relative rounded-[26px] border border-white/[0.08] p-4 sm:p-5">
        {/* Hardware branding strip */}
        <div className="mb-3 flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                snapshot.keyboard_paused_by_mobile
                  ? "bg-amber-400 shadow-[0_0_8px_#fbbf24]"
                  : snapshot.deck_active
                  ? "bg-emerald-400 shadow-[0_0_8px_#34d399]"
                  : "bg-zinc-600"
              }`}
            />
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.22em] text-zinc-400">
              {visualLayout.badgeLabel}
              {kbSettings.mode === "specific_device" && kbSettings.target_device_name
                ? ` · ${kbSettings.target_device_name.slice(0, 16)}`
                : ""}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {snapshot.mobile_status?.running &&
              snapshot.mobile_status.connected_clients > 0 && (
                <span
                  title={
                    snapshot.keyboard_paused_by_mobile
                      ? lang === "en"
                        ? "Mobile-Only mode active — physical keyboard shortcuts paused"
                        : "Mode Khusus HP aktif — tombol keyboard dimatikan sementara"
                      : lang === "en"
                      ? `Mobile Companion connected (${snapshot.mobile_status.connected_clients})`
                      : `HP tersambung (${snapshot.mobile_status.connected_clients} perangkat)`
                  }
                  className={`flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold ${
                    snapshot.keyboard_paused_by_mobile
                      ? "border-amber-500/45 bg-amber-500/15 text-amber-200"
                      : "border-emerald-500/45 bg-emerald-500/15 text-emerald-300"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 animate-pulse rounded-full ${
                      snapshot.keyboard_paused_by_mobile ? "bg-amber-400" : "bg-emerald-400"
                    }`}
                  />
                  <Smartphone size={10} />
                  <span>
                    {snapshot.keyboard_paused_by_mobile
                      ? lang === "en"
                        ? `Mobile (${snapshot.mobile_status.connected_clients}) · KB OFF`
                        : `HP (${snapshot.mobile_status.connected_clients}) · KB MATI`
                      : lang === "en"
                      ? `Mobile (${snapshot.mobile_status.connected_clients})`
                      : `HP (${snapshot.mobile_status.connected_clients})`}
                  </span>
                </span>
              )}
            <span className="font-mono text-[10px] text-zinc-500">
              {profile?.name ?? "Default"}
              {inFolder
                ? ` / ${snapshot.folder_breadcrumbs[snapshot.folder_breadcrumbs.length - 1].name}`
                : ` · ${profile?.pages[snapshot.active_page_index]?.name ?? "Page 1"}`}
            </span>
          </div>
        </div>

        {/* Adaptive Physical Deck Layout matching selected Keyboard Trigger Preset */}
        {visualLayout.layout === "function_bar" ? (
          <div className="space-y-3">
            {/* Function Key Rows: F1–F6 / F7–F12 (or F13–F24) */}
            <div
              className="grid gap-2.5"
              style={{
                gridTemplateColumns: "repeat(6, 86px)",
                gridTemplateRows: "repeat(2, 76px)",
              }}
            >
              {FUNCTION_ROW_TOP_KEYS.map((key) => renderDeckTile(key, null))}
            </div>

            <div className="flex items-center gap-2 px-1">
              <div className="h-px flex-1 bg-white/10" />
              <span className="font-mono text-[9px] font-semibold uppercase tracking-[0.22em] text-zinc-500">
                {lang === "en" ? "Navigation Cluster" : "Blok Navigasi"}
              </span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            {/* Navigation Row: INS / HOME / PGUP / END / PGDN */}
            <div
              className="grid gap-2.5"
              style={{
                gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
                gridTemplateRows: "74px",
              }}
            >
              {FUNCTION_ROW_NAV_KEYS.map((key) => renderDeckTile(key, null))}
            </div>
          </div>
        ) : visualLayout.layout === "qwerty_left" || visualLayout.layout === "uniform_grid" ? (
          <div
            className="grid gap-2.5"
            style={{
              gridTemplateColumns: "repeat(4, 88px)",
              gridTemplateRows: "repeat(5, 70px)",
            }}
          >
            {QWERTY_LEFT_LAYOUT.map((cell) => renderDeckTile(cell.key, cell))}
          </div>
        ) : (
          <div
            className="grid gap-2.5"
            style={{
              gridTemplateColumns: "repeat(4, 88px)",
              gridTemplateRows: "repeat(5, 72px)",
            }}
          >
            {NUMPAD_LAYOUT.map((spec) => renderDeckTile(spec.key))}
          </div>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-3 text-[11px] text-zinc-500">
        <span>{t(lang, "swapTip")}</span>
        {lastPressedKey && (
          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 font-mono text-[10px] text-emerald-300">
            {lang === "en" ? "Last key:" : "Terakhir ditekan:"}{" "}
            {getSlotTriggerCap(lastPressedKey, snapshot.config.settings).isCustom
              ? getSlotTriggerCap(lastPressedKey, snapshot.config.settings).label
              : lastPressedKey}
          </span>
        )}
      </div>

      {/* Right-click context menu */}
      {ctxMenu && (
        <div
          style={{ left: ctxMenu.x, top: ctxMenu.y }}
          className="fixed z-50 w-44 rounded-xl border border-zinc-700/80 bg-[#141824] p-1.5 text-xs text-zinc-200 shadow-2xl"
        >
          {ctxBinding && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await tauriApi.testAction(ctxBinding.action);
                } catch (err) {
                  pushToast("error", String(err));
                }
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
            >
              <Play size={13} className="text-emerald-400" />
              {t(lang, "testAction")}
            </button>
          )}
          {ctxBinding && (
            <button
              type="button"
              onClick={() => {
                setClipboardBinding(ctxBinding);
                pushToast("info", lang === "en" ? "Key copied" : "Tombol disalin");
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
            >
              <Copy size={13} className="text-sky-400" />
              {lang === "en" ? "Copy Key" : "Salin Tombol"}
            </button>
          )}
          {clipboardBinding && (
            <button
              type="button"
              onClick={() => setBinding(ctxMenu.key, clipboardBinding)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-white/10"
            >
              <ClipboardPaste size={13} className="text-violet-400" />
              {lang === "en" ? "Paste Key" : "Tempel Tombol"}
            </button>
          )}
          {ctxBinding && (
            <button
              type="button"
              onClick={() => setBinding(ctxMenu.key, null)}
              className="mt-0.5 flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-rose-400 hover:bg-rose-500/15"
            >
              <Trash2 size={13} />
              {t(lang, "clearKey")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

import { create } from "zustand";
import { tauriApi } from "../lib/tauriApi";
import type {
  AppConfig,
  DeckFolder,
  DeckPage,
  FrontendStateSnapshot,
  KeyBinding,
  NumpadKey,
  Profile,
  ToastEvent,
} from "../types/deck";

export interface ToastItem extends ToastEvent {
  id: string;
}

const MIN_PRESS_VISUAL_MS = 175;
const STUCK_VISUAL_WATCHDOG_MS = 1600;
const pressDownAt: Partial<Record<NumpadKey, number>> = {};
const releaseTimers: Partial<Record<NumpadKey, number>> = {};
const watchdogTimers: Partial<Record<NumpadKey, number>> = {};

interface DeckStore {
  snapshot: FrontendStateSnapshot | null;
  selectedKey: NumpadKey | null;
  pressedKeys: Partial<Record<NumpadKey, boolean>>;
  pulseSeq: Partial<Record<NumpadKey, number>>;
  lastPressedKey: NumpadKey | null;
  clipboardBinding: KeyBinding | null;
  toasts: ToastItem[];
  initialized: boolean;

  init: () => Promise<() => void>;
  applySnapshot: (snap: FrontendStateSnapshot) => void;
  setSelectedKey: (key: NumpadKey | null) => void;
  setClipboardBinding: (b: KeyBinding | null) => void;
  pushToast: (kind: ToastEvent["kind"], message: string) => void;
  dismissToast: (id: string) => void;

  // Config mutation helpers (immutable clone + persist via Rust)
  mutateConfig: (mutator: (cfg: AppConfig) => void) => Promise<void>;
  setBinding: (key: NumpadKey, binding: KeyBinding | null) => Promise<void>;
  swapKeys: (from: NumpadKey, to: NumpadKey) => Promise<void>;
  assignNewFolderToKey: (key: NumpadKey, folderName?: string) => Promise<void>;
}

export function getActiveProfile(snap: FrontendStateSnapshot | null): Profile | null {
  if (!snap) return null;
  return (
    snap.config.profiles.find((p) => p.id === snap.active_profile_id) ??
    snap.config.profiles[0] ??
    null
  );
}

export function getActiveContainerBindings(
  snap: FrontendStateSnapshot | null
): Partial<Record<NumpadKey, KeyBinding>> {
  const profile = getActiveProfile(snap);
  if (!profile || !snap) return {};
  if (snap.folder_breadcrumbs.length > 0) {
    const lastId = snap.folder_breadcrumbs[snap.folder_breadcrumbs.length - 1].id;
    return profile.folders[lastId]?.bindings ?? {};
  }
  const page: DeckPage | undefined =
    profile.pages[Math.min(snap.active_page_index, profile.pages.length - 1)];
  return page?.bindings ?? {};
}

export const useDeckStore = create<DeckStore>((set, get) => ({
  snapshot: null,
  selectedKey: "Num8",
  pressedKeys: {},
  pulseSeq: {},
  lastPressedKey: null,
  clipboardBinding: null,
  toasts: [],
  initialized: false,

  init: async () => {
    const snap = await tauriApi.getState();
    set({ snapshot: snap, initialized: true });

    const unlistenState = await tauriApi.onStateUpdated((next) => {
      set({ snapshot: next });
    });

    const clearAllPressed = () => {
      for (const k of Object.keys(releaseTimers) as NumpadKey[]) {
        if (releaseTimers[k]) window.clearTimeout(releaseTimers[k]);
        delete releaseTimers[k];
      }
      for (const k of Object.keys(watchdogTimers) as NumpadKey[]) {
        if (watchdogTimers[k]) window.clearTimeout(watchdogTimers[k]);
        delete watchdogTimers[k];
      }
      set({ pressedKeys: {} });
    };

    const unlistenKey = await tauriApi.onKeyState(({ key, pressed }) => {
      if (pressed) {
        if (releaseTimers[key]) {
          window.clearTimeout(releaseTimers[key]);
          delete releaseTimers[key];
        }
        if (watchdogTimers[key]) {
          window.clearTimeout(watchdogTimers[key]);
        }
        pressDownAt[key] = performance.now();
        // Safety watchdog in case OS Lock Screen / Sleep / UAC drops WM_KEYUP
        watchdogTimers[key] = window.setTimeout(() => {
          delete watchdogTimers[key];
          set((s) => ({
            pressedKeys: { ...s.pressedKeys, [key]: false },
          }));
        }, STUCK_VISUAL_WATCHDOG_MS);
        set((s) => ({
          pressedKeys: { ...s.pressedKeys, [key]: true },
          pulseSeq: { ...s.pulseSeq, [key]: (s.pulseSeq[key] ?? 0) + 1 },
          lastPressedKey: key,
        }));
      } else {
        if (watchdogTimers[key]) {
          window.clearTimeout(watchdogTimers[key]);
          delete watchdogTimers[key];
        }
        const downAt = pressDownAt[key] ?? 0;
        const remaining = MIN_PRESS_VISUAL_MS - (performance.now() - downAt);
        if (remaining > 15) {
          if (releaseTimers[key]) window.clearTimeout(releaseTimers[key]);
          releaseTimers[key] = window.setTimeout(() => {
            delete releaseTimers[key];
            set((s) => ({
              pressedKeys: { ...s.pressedKeys, [key]: false },
            }));
          }, remaining);
        } else {
          set((s) => ({
            pressedKeys: { ...s.pressedKeys, [key]: false },
          }));
        }
      }
    });

    const unlistenClearPressed = await tauriApi.onClearPressed(clearAllPressed);
    const handleVisibilityOrFocus = () => clearAllPressed();
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);

    const unlistenToast = await tauriApi.onToast((toast) => {
      get().pushToast(toast.kind, toast.message);
    });

    return () => {
      unlistenState();
      unlistenKey();
      unlistenClearPressed();
      unlistenToast();
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  },

  applySnapshot: (snap) => set({ snapshot: snap }),
  setSelectedKey: (key) => set({ selectedKey: key }),
  setClipboardBinding: (b) => set({ clipboardBinding: b ? structuredClone(b) : null }),

  pushToast: (kind, message) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, kind, message }] }));
    window.setTimeout(() => {
      get().dismissToast(id);
    }, 3200);
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((item) => item.id !== id) })),

  mutateConfig: async (mutator) => {
    const snap = get().snapshot;
    if (!snap) return;
    const draft = structuredClone(snap.config);
    mutator(draft);
    try {
      const updated = await tauriApi.saveConfig(draft);
      set({ snapshot: updated });
    } catch (err) {
      get().pushToast("error", String(err));
    }
  },

  setBinding: async (key, binding) => {
    const snap = get().snapshot;
    if (!snap) return;
    const activeProfileId = snap.active_profile_id;
    const folderId =
      snap.folder_breadcrumbs.length > 0
        ? snap.folder_breadcrumbs[snap.folder_breadcrumbs.length - 1].id
        : null;
    const pageIndex = snap.active_page_index;

    await get().mutateConfig((cfg) => {
      const profile = cfg.profiles.find((p) => p.id === activeProfileId) ?? cfg.profiles[0];
      if (!profile) return;
      const targetMap = folderId
        ? profile.folders[folderId]?.bindings
        : profile.pages[Math.min(pageIndex, profile.pages.length - 1)]?.bindings;
      if (!targetMap) return;
      if (binding) {
        targetMap[key] = structuredClone(binding);
      } else {
        delete targetMap[key];
      }
    });
  },

  swapKeys: async (from, to) => {
    if (from === to) return;
    const snap = get().snapshot;
    if (!snap) return;
    const activeProfileId = snap.active_profile_id;
    const folderId =
      snap.folder_breadcrumbs.length > 0
        ? snap.folder_breadcrumbs[snap.folder_breadcrumbs.length - 1].id
        : null;
    const pageIndex = snap.active_page_index;

    await get().mutateConfig((cfg) => {
      const profile = cfg.profiles.find((p) => p.id === activeProfileId) ?? cfg.profiles[0];
      if (!profile) return;
      const targetMap = folderId
        ? profile.folders[folderId]?.bindings
        : profile.pages[Math.min(pageIndex, profile.pages.length - 1)]?.bindings;
      if (!targetMap) return;

      const a = targetMap[from];
      const b = targetMap[to];
      if (b) {
        targetMap[from] = b;
      } else {
        delete targetMap[from];
      }
      if (a) {
        targetMap[to] = a;
      } else {
        delete targetMap[to];
      }
    });
    set({ selectedKey: to });
  },

  assignNewFolderToKey: async (key, folderName = "New Folder") => {
    const snap = get().snapshot;
    if (!snap) return;
    const activeProfileId = snap.active_profile_id;
    const parentFolderId =
      snap.folder_breadcrumbs.length > 0
        ? snap.folder_breadcrumbs[snap.folder_breadcrumbs.length - 1].id
        : null;
    const pageIndex = snap.active_page_index;
    const newFolderId = `folder-${Date.now().toString(36)}`;

    await get().mutateConfig((cfg) => {
      const profile = cfg.profiles.find((p) => p.id === activeProfileId) ?? cfg.profiles[0];
      if (!profile) return;
      const newFolder: DeckFolder = {
        id: newFolderId,
        name: folderName,
        bindings: {},
      };
      profile.folders[newFolderId] = newFolder;

      const targetMap = parentFolderId
        ? profile.folders[parentFolderId]?.bindings
        : profile.pages[Math.min(pageIndex, profile.pages.length - 1)]?.bindings;
      if (!targetMap) return;

      targetMap[key] = {
        label: folderName,
        show_label: true,
        icon: { kind: "lucide", name: "Folder" },
        bg_color: "#262118",
        accent_color: "#fbbf24",
        text_color: "#f4f4f5",
        action: { type: "open_folder", folder_id: newFolderId },
        repeat_on_hold: false,
      };
    });
    set({ selectedKey: key });
  },
}));

import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { useEffect, useState } from "react";
import { ActionLibrarySidebar } from "./components/ActionLibrarySidebar";
import { KeyInspectorPanel } from "./components/KeyInspectorPanel";
import { NumpadDeckGrid } from "./components/NumpadDeckGrid";
import { ProfileManagerModal } from "./components/ProfileManagerModal";
import { SettingsModal, type SettingsTabId } from "./components/SettingsModal";
import { TopBar } from "./components/TopBar";
import { ACTION_CATALOG } from "./lib/actionCatalog";
import { ICON_REGISTRY } from "./lib/icons";
import { useThemeSync } from "./lib/useThemeSync";
import { useDeckStore } from "./store/useDeckStore";
import type { NumpadKey } from "./types/deck";

export function App() {
  const init = useDeckStore((s) => s.init);
  const snapshot = useDeckStore((s) => s.snapshot);
  const toasts = useDeckStore((s) => s.toasts);
  const setBinding = useDeckStore((s) => s.setBinding);
  const swapKeys = useDeckStore((s) => s.swapKeys);
  const assignNewFolderToKey = useDeckStore((s) => s.assignNewFolderToKey);
  const setSelectedKey = useDeckStore((s) => s.setSelectedKey);

  const [profilesOpen, setProfilesOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabId | null>(null);
  const [isWideLayout, setIsWideLayout] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)").matches : true
  );
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [drawerSidebarOpen, setDrawerSidebarOpen] = useState(false);
  const [activeDrag, setActiveDrag] = useState<{
    label: string;
    icon?: string;
    accent?: string;
  } | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = (e: MediaQueryListEvent) => {
      setIsWideLayout(e.matches);
      if (e.matches) setDrawerSidebarOpen(false);
    };
    setIsWideLayout(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!drawerSidebarOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerSidebarOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerSidebarOpen]);

  const sidebarVisible = isWideLayout ? desktopSidebarOpen : drawerSidebarOpen;
  const toggleSidebar = () => {
    if (isWideLayout) {
      setDesktopSidebarOpen((v) => !v);
    } else {
      setDrawerSidebarOpen((v) => !v);
    }
  };

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    })
  );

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

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as
      | { source: "catalog"; templateId: string }
      | { source: "deck-key"; key: NumpadKey }
      | undefined;
    if (!data) return;
    const lang = snapshot?.config.settings.language ?? "en";
    if (data.source === "catalog") {
      const tpl = ACTION_CATALOG.find((x) => x.id === data.templateId);
      if (tpl) {
        setActiveDrag({
          label: lang === "en" ? tpl.titleEn : tpl.titleId,
          icon: tpl.lucideIcon,
          accent: tpl.accentColor,
        });
      }
    } else if (data.source === "deck-key") {
      setActiveDrag({
        label: `Swap ${data.key}`,
        accent: "#38bdf8",
      });
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    setActiveDrag(null);
    const { active, over } = event;
    if (!over) return;

    const targetKey = over.data.current?.targetKey as NumpadKey | undefined;
    if (!targetKey) return;

    const sourceData = active.data.current as
      | { source: "catalog"; templateId: string }
      | { source: "deck-key"; key: NumpadKey }
      | undefined;
    if (!sourceData) return;

    const lang = snapshot?.config.settings.language ?? "en";

    if (sourceData.source === "catalog") {
      const tpl = ACTION_CATALOG.find((x) => x.id === sourceData.templateId);
      if (!tpl) return;
      if (tpl.id === "open_folder") {
        await assignNewFolderToKey(targetKey, lang === "id" ? "Folder Baru" : "New Folder");
      } else {
        await setBinding(targetKey, tpl.createBinding(lang));
        setSelectedKey(targetKey);
      }
    } else if (sourceData.source === "deck-key") {
      await swapKeys(sourceData.key, targetKey);
    }
  };

  if (!snapshot) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#0c0e14] text-sm text-zinc-400">
        Loading NumDeck Wann...
      </div>
    );
  }

  const DragIcon = activeDrag?.icon ? ICON_REGISTRY[activeDrag.icon] : null;

  return (
    <DndContext sensors={sensors} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
      <div className="flex h-full w-full flex-col overflow-hidden bg-[#0c0e14] text-zinc-100">
        <TopBar
          onOpenProfiles={() => setProfilesOpen(true)}
          onOpenSettings={(tab) => setSettingsTab(tab ?? "keyboard")}
          sidebarOpen={sidebarVisible}
          onToggleSidebar={toggleSidebar}
        />

        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-[radial-gradient(ellipse_at_top,rgba(56,189,248,0.07),transparent_58%)]">
            <div className="nd-deck-stage min-h-0 flex-1 overflow-hidden">
              <div className="nd-deck-stage-inner flex h-full w-full flex-col overflow-auto">
                <NumpadDeckGrid />
              </div>
            </div>
            <KeyInspectorPanel />
          </main>

          {isWideLayout && desktopSidebarOpen && (
            <ActionLibrarySidebar onClose={() => setDesktopSidebarOpen(false)} />
          )}

          {!isWideLayout && drawerSidebarOpen && (
            <>
              <div
                onClick={() => setDrawerSidebarOpen(false)}
                className="fixed inset-0 z-30 bg-black/50 backdrop-blur-[2px]"
              />
              <ActionLibrarySidebar
                isDrawer
                onClose={() => setDrawerSidebarOpen(false)}
              />
            </>
          )}
        </div>

        {/* Toast notifications */}
        <div className="pointer-events-none fixed bottom-4 left-4 z-50 flex flex-col gap-2">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`rounded-xl border px-3.5 py-2 text-xs font-medium shadow-xl backdrop-blur-md ${
                toast.kind === "error"
                  ? "border-rose-500/50 bg-rose-950/90 text-rose-200"
                  : toast.kind === "success"
                  ? "border-emerald-500/50 bg-emerald-950/90 text-emerald-200"
                  : "border-sky-500/40 bg-[#141a2b]/95 text-sky-100"
              }`}
            >
              {toast.message}
            </div>
          ))}
        </div>

        {profilesOpen && <ProfileManagerModal onClose={() => setProfilesOpen(false)} />}
        {settingsTab && (
          <SettingsModal
            initialTab={settingsTab}
            onClose={() => setSettingsTab(null)}
          />
        )}
      </div>

      <DragOverlay dropAnimation={null}>
        {activeDrag && (
          <div className="flex items-center gap-2 rounded-xl border border-sky-400/70 bg-[#151b2b]/95 px-3 py-2 text-xs font-semibold text-white shadow-2xl">
            {DragIcon && <DragIcon size={15} style={{ color: activeDrag.accent }} />}
            <span>{activeDrag.label}</span>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

import { useDraggable } from "@dnd-kit/core";
import { ChevronDown, ChevronRight, GripVertical, Plus, Search, X } from "lucide-react";
import { useMemo, useState } from "react";
import {
  ACTION_CATALOG,
  ACTION_CATEGORIES,
  type ActionTemplate,
} from "../lib/actionCatalog";
import { t } from "../lib/i18n";
import { ICON_REGISTRY } from "../lib/icons";
import { toLightSafeColor, useResolvedTheme } from "../lib/themeColors";
import { useDeckStore } from "../store/useDeckStore";
import type { Lang } from "../types/deck";

function DraggableActionItem({
  tpl,
  lang,
  isLight,
  isDrawer,
  onQuickAssign,
}: {
  tpl: ActionTemplate;
  lang: Lang;
  isLight: boolean;
  isDrawer?: boolean;
  onQuickAssign: (tpl: ActionTemplate) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `catalog-${tpl.id}`,
    data: { source: "catalog", templateId: tpl.id },
  });

  const Icon = ICON_REGISTRY[tpl.lucideIcon];
  const iconColor = isLight ? toLightSafeColor(tpl.accentColor) : tpl.accentColor;

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onDoubleClick={() => onQuickAssign(tpl)}
      title={lang === "en" ? tpl.descEn : tpl.descId}
      className={[
        "group flex cursor-grab items-center gap-2.5 rounded-xl border border-white/[0.05] bg-[#151925] px-2.5 py-2 transition-all hover:border-white/15 hover:bg-[#1a2030] active:cursor-grabbing",
        isDragging ? "opacity-40" : "",
      ].join(" ")}
    >
      <div
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15"
        style={{
          backgroundColor: isLight ? `${iconColor}16` : tpl.bgColor,
          borderColor: isLight ? `${iconColor}33` : undefined,
        }}
      >
        {Icon && <Icon size={16} style={{ color: iconColor }} />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-medium text-zinc-100">
          {lang === "en" ? tpl.titleEn : tpl.titleId}
        </div>
        <div className="truncate text-[10px] text-zinc-500">
          {lang === "en" ? tpl.descEn : tpl.descId}
        </div>
      </div>
      {isDrawer ? (
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onQuickAssign(tpl);
          }}
          title={lang === "en" ? "Assign to selected key" : "Pasang ke tombol terpilih"}
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
        >
          <Plus size={12} />
        </button>
      ) : (
        <GripVertical
          size={14}
          className="shrink-0 text-zinc-600 transition-colors group-hover:text-zinc-400"
        />
      )}
    </div>
  );
}

interface ActionLibrarySidebarProps {
  isDrawer?: boolean;
  onClose?: () => void;
}

export function ActionLibrarySidebar({
  isDrawer = false,
  onClose,
}: ActionLibrarySidebarProps) {
  const snapshot = useDeckStore((s) => s.snapshot);
  const selectedKey = useDeckStore((s) => s.selectedKey);
  const setBinding = useDeckStore((s) => s.setBinding);
  const assignNewFolderToKey = useDeckStore((s) => s.assignNewFolderToKey);
  const pushToast = useDeckStore((s) => s.pushToast);

  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const lang = snapshot?.config.settings.language ?? "en";
  const isLight = useResolvedTheme(snapshot?.config.settings.theme) === "light";

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return ACTION_CATALOG;
    return ACTION_CATALOG.filter(
      (item) =>
        item.titleId.toLowerCase().includes(q) ||
        item.titleEn.toLowerCase().includes(q) ||
        item.descId.toLowerCase().includes(q) ||
        item.descEn.toLowerCase().includes(q)
    );
  }, [query]);

  const handleQuickAssign = async (tpl: ActionTemplate) => {
    if (!snapshot || !selectedKey) {
      pushToast(
        "info",
        lang === "en"
          ? "Select a Numpad key first"
          : "Pilih tombol Numpad terlebih dahulu"
      );
      return;
    }
    const inFolder = snapshot.folder_breadcrumbs.length > 0;
    const isCustomHotkey = snapshot.config.settings.toggle_mode === "custom_hotkey";
    if (!isCustomHotkey && selectedKey === "NumLock") {
      pushToast("info", t(lang, "numlockReservedNotice"));
      return;
    }
    if (inFolder && selectedKey === "Divide") {
      pushToast("info", t(lang, "autoBackNotice"));
      return;
    }
    if (tpl.id === "open_folder") {
      await assignNewFolderToKey(selectedKey, lang === "id" ? "Folder Baru" : "New Folder");
    } else {
      await setBinding(selectedKey, tpl.createBinding(lang));
    }
    if (isDrawer) {
      onClose?.();
    }
  };

  return (
    <aside
      className={
        isDrawer
          ? "fixed inset-y-0 right-0 z-40 flex w-[min(320px,86dvw)] flex-col border-l border-white/10 bg-[#10131c] shadow-2xl"
          : "flex w-64 shrink-0 flex-col border-l border-white/[0.07] bg-[#10131c] xl:w-72 2xl:w-80"
      }
    >
      <div className="border-b border-white/[0.07] px-3.5 py-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
            {t(lang, "actionLibrary")}
          </h2>
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
              {ACTION_CATALOG.length}
            </span>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                title={lang === "en" ? "Close Action Library" : "Tutup Pustaka Aksi"}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
        <p className="mt-1 text-[11px] text-zinc-500">
          {isDrawer
            ? lang === "en"
              ? "Click + or double-click any action to assign it to the selected key."
              : "Klik + atau klik ganda aksi untuk pasang ke tombol yang dipilih."
            : t(lang, "dragHint")}
        </p>

        <div className="relative mt-2.5">
          <Search
            size={14}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500"
          />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(lang, "searchActions")}
            className="w-full rounded-lg border border-white/10 bg-[#0b0d14] py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-sky-500/70"
          />
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3">
        {ACTION_CATEGORIES.map((cat) => {
          const items = filtered.filter((i) => i.category === cat.id);
          if (items.length === 0) return null;
          const isCollapsed = collapsed[cat.id] && !query.trim();

          return (
            <div key={cat.id}>
              <button
                type="button"
                onClick={() =>
                  setCollapsed((c) => ({ ...c, [cat.id]: !c[cat.id] }))
                }
                className="mb-1.5 flex w-full items-center justify-between px-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400 hover:text-zinc-200"
              >
                <span>{lang === "en" ? cat.labelEn : cat.labelId}</span>
                {isCollapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
              </button>
              {!isCollapsed && (
                <div className="space-y-1.5">
                  {items.map((tpl) => (
                    <DraggableActionItem
                      key={tpl.id}
                      tpl={tpl}
                      lang={lang}
                      isLight={isLight}
                      isDrawer={isDrawer}
                      onQuickAssign={handleQuickAssign}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}

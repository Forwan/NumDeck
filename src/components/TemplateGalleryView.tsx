import { Check, Download, Sparkles } from "lucide-react";
import { useState } from "react";
import { ICON_REGISTRY } from "../lib/icons";
import {
  STARTER_TEMPLATES,
  type StarterTemplatePreset,
} from "../lib/starterTemplates";
import { tauriApi } from "../lib/tauriApi";
import { toLightSafeColor, useResolvedTheme } from "../lib/themeColors";
import { useDeckStore } from "../store/useDeckStore";
import type { Lang } from "../types/deck";

interface TemplateGalleryViewProps {
  lang: Lang;
  onImported?: (profileId: string) => void;
}

const CATEGORY_FILTERS = [
  { id: "all", labelEn: "All", labelId: "Semua" },
  { id: "streaming", labelEn: "Streaming", labelId: "Streaming" },
  { id: "editing", labelEn: "Editing", labelId: "Editing" },
  { id: "gaming", labelEn: "Gaming", labelId: "Gaming" },
  { id: "coding", labelEn: "Coding", labelId: "Coding" },
  { id: "design", labelEn: "Design", labelId: "Desain" },
] as const;

export function TemplateGalleryView({ lang, onImported }: TemplateGalleryViewProps) {
  const snapshot = useDeckStore((s) => s.snapshot);
  const mutateConfig = useDeckStore((s) => s.mutateConfig);
  const pushToast = useDeckStore((s) => s.pushToast);
  const isLight = useResolvedTheme(snapshot?.config.settings.theme) === "light";

  const [filter, setFilter] = useState<(typeof CATEGORY_FILTERS)[number]["id"]>("all");
  const [linkApps, setLinkApps] = useState(true);
  const [justImportedId, setJustImportedId] = useState<string | null>(null);

  const visibleTemplates =
    filter === "all"
      ? STARTER_TEMPLATES
      : STARTER_TEMPLATES.filter((t) => t.category === filter);

  const handleInstallTemplate = async (preset: StarterTemplatePreset) => {
    if (!snapshot) return;
    const built = preset.buildProfile(linkApps);

    // Avoid duplicate profile name collision neatly
    const existingNames = new Set(
      snapshot.config.profiles.map((p) => p.name.toLowerCase())
    );
    if (existingNames.has(built.name.toLowerCase())) {
      let n = 2;
      while (existingNames.has(`${built.name} (${n})`.toLowerCase())) {
        n += 1;
      }
      built.name = `${built.name} (${n})`;
    }

    await mutateConfig((cfg) => {
      cfg.profiles.push(built);
    });
    await tauriApi.switchProfile(built.id, true);

    setJustImportedId(preset.id);
    window.setTimeout(() => {
      setJustImportedId((cur) => (cur === preset.id ? null : cur));
    }, 2200);

    pushToast(
      "success",
      lang === "en"
        ? `Imported "${built.name}" and activated it!`
        : `Template "${built.name}" berhasil diimpor & diaktifkan!`
    );
    onImported?.(built.id);
  };

  return (
    <div className="space-y-3">
      {/* Header banner */}
      <div className="rounded-xl border border-sky-500/30 bg-sky-500/[0.06] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
            <Sparkles size={14} className="text-sky-400" />
            <span>
              {lang === "en"
                ? "Ready-to-Use Profile Templates"
                : "Galeri Template Siap Pakai"}
            </span>
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-300">
            <input
              type="checkbox"
              checked={linkApps}
              onChange={(e) => setLinkApps(e.target.checked)}
              className="h-3.5 w-3.5 accent-sky-500"
            />
            <span>
              {lang === "en"
                ? "Auto-link .exe apps"
                : "Auto-switch aplikasi (.exe)"}
            </span>
          </label>
        </div>
        <p className="mt-1 text-[11px] text-zinc-400">
          {lang === "en"
            ? "Add complete pre-built Stream Deck layouts in 1 click. Importing creates a new profile without overwriting your existing keys."
            : "Tambahkan layout Stream Deck lengkap cukup 1 klik. Import akan membuat profil baru tanpa menimpa tombol kamu yang sudah ada."}
        </p>

        {/* Category Filter Pills */}
        <div className="mt-2.5 flex flex-wrap gap-1">
          {CATEGORY_FILTERS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setFilter(c.id)}
              className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold transition-colors ${
                filter === c.id
                  ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                  : "border-white/10 bg-[#0b0d14] text-zinc-400 hover:border-white/20 hover:text-zinc-200"
              }`}
            >
              {lang === "en" ? c.labelEn : c.labelId}
            </button>
          ))}
        </div>
      </div>

      {/* Template Cards */}
      <div className="space-y-2.5">
        {visibleTemplates.map((tpl) => {
          const Icon = ICON_REGISTRY[tpl.icon];
          const iconColor = isLight ? toLightSafeColor(tpl.accentColor) : tpl.accentColor;
          const imported = justImportedId === tpl.id;
          const highlights = lang === "en" ? tpl.highlightsEn : tpl.highlightsId;

          return (
            <div
              key={tpl.id}
              className="rounded-xl border border-white/10 bg-[#0b0d14] p-3 transition-colors hover:border-white/20"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2.5">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15"
                    style={{
                      backgroundColor: isLight ? `${iconColor}18` : tpl.bgColor,
                      borderColor: isLight ? `${iconColor}35` : `${tpl.accentColor}40`,
                    }}
                  >
                    {Icon && <Icon size={20} style={{ color: iconColor }} />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-zinc-100">
                        {lang === "en" ? tpl.nameEn : tpl.nameId}
                      </span>
                      {tpl.suggestedApps.length > 0 && (
                        <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[9px] text-zinc-400">
                          {tpl.suggestedApps[0]}
                          {tpl.suggestedApps.length > 1
                            ? ` +${tpl.suggestedApps.length - 1}`
                            : ""}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-snug text-zinc-400">
                      {lang === "en" ? tpl.descEn : tpl.descId}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => handleInstallTemplate(tpl)}
                  className={`flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition-all ${
                    imported
                      ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-200"
                      : "border-sky-500/45 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                  }`}
                >
                  {imported ? (
                    <>
                      <Check size={12} />
                      <span>{lang === "en" ? "Added!" : "Ditambahkan!"}</span>
                    </>
                  ) : (
                    <>
                      <Download size={12} />
                      <span>{lang === "en" ? "Add Profile" : "Pakai"}</span>
                    </>
                  )}
                </button>
              </div>

              {/* Included Key Highlights */}
              <div className="mt-2.5 flex flex-wrap gap-1">
                {highlights.map((h) => (
                  <span
                    key={h}
                    className="rounded-md border border-white/[0.07] bg-white/[0.04] px-2 py-0.5 text-[10px] text-zinc-300"
                  >
                    {h}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

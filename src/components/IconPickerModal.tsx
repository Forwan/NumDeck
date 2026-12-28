import { open } from "@tauri-apps/plugin-dialog";
import { ImagePlus, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { ICON_NAMES, ICON_REGISTRY, POPULAR_EMOJIS } from "../lib/icons";
import { toLightSafeColor, useResolvedTheme } from "../lib/themeColors";
import { tauriApi } from "../lib/tauriApi";
import { useDeckStore } from "../store/useDeckStore";
import type { KeyIcon, Lang } from "../types/deck";

interface IconPickerModalProps {
  current: KeyIcon;
  accentColor: string;
  lang: Lang;
  onSelect: (icon: KeyIcon) => void;
  onClose: () => void;
}

export function IconPickerModal({
  current,
  accentColor,
  lang,
  onSelect,
  onClose,
}: IconPickerModalProps) {
  const themeSetting = useDeckStore((s) => s.snapshot?.config.settings.theme);
  const isLight = useResolvedTheme(themeSetting) === "light";
  const displayColor = isLight ? toLightSafeColor(accentColor) : accentColor;

  const [tab, setTab] = useState<"lucide" | "emoji" | "image">(
    current.kind === "emoji" ? "emoji" : current.kind === "image" ? "image" : "lucide"
  );
  const [search, setSearch] = useState("");
  const [customEmoji, setCustomEmoji] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const filteredIcons = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return ICON_NAMES;
    return ICON_NAMES.filter((name) => name.toLowerCase().includes(q));
  }, [search]);

  const handleImportImage = async () => {
    setError(null);
    try {
      const picked = await open({
        multiple: false,
        filters: [
          { name: "Images", extensions: ["png", "jpg", "jpeg", "webp", "svg", "gif"] },
        ],
      });
      if (!picked || Array.isArray(picked)) return;
      const savedName = await tauriApi.importCustomIcon(picked);
      onSelect({ kind: "image", file_name: savedName });
      onClose();
    } catch (err) {
      setError(String(err));
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2.5 backdrop-blur-sm sm:p-4"
    >
      <div className="flex max-h-[min(86dvh,640px)] w-full max-w-[min(94dvw,560px)] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#121520] shadow-2xl">
        <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
          <h3 className="text-sm font-semibold text-white">
            {lang === "en" ? "Choose Key Icon" : "Pilih Ikon Tombol"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-white/10 bg-[#0e1018] px-4 py-2 text-xs">
          {(["lucide", "emoji", "image"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${
                tab === key
                  ? "bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/40"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
              }`}
            >
              {key === "lucide"
                ? lang === "en"
                  ? "Vector Icons"
                  : "Ikon Vektor"
                : key === "emoji"
                ? "Emoji"
                : lang === "en"
                ? "Custom Image"
                : "Gambar Kustom"}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              onSelect({ kind: "none" });
              onClose();
            }}
            className="ml-auto rounded-lg px-2.5 py-1.5 text-zinc-400 hover:bg-white/5 hover:text-rose-300"
          >
            {lang === "en" ? "No Icon" : "Tanpa Ikon"}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {tab === "lucide" && (
            <>
              <div className="relative mb-3">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={lang === "en" ? "Filter icon name..." : "Cari nama ikon..."}
                  className="w-full rounded-lg border border-white/10 bg-[#0b0d14] py-1.5 pl-9 pr-3 text-xs text-zinc-100 outline-none focus:border-sky-500/70"
                />
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(46px,1fr))] gap-2">
                {filteredIcons.map((name) => {
                  const Icon = ICON_REGISTRY[name];
                  const active = current.kind === "lucide" && current.name === name;
                  return (
                    <button
                      key={name}
                      type="button"
                      title={name}
                      onClick={() => {
                        onSelect({ kind: "lucide", name });
                        onClose();
                      }}
                      className={`flex h-12 flex-col items-center justify-center rounded-xl border transition-all ${
                        active
                          ? "border-sky-400 bg-sky-500/20 ring-2 ring-sky-400/40"
                          : "border-white/10 bg-[#171b28] hover:border-white/25 hover:bg-[#1f2536]"
                      }`}
                    >
                      <Icon size={20} style={{ color: displayColor }} />
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {tab === "emoji" && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customEmoji}
                  onChange={(e) => setCustomEmoji(e.target.value)}
                  placeholder={lang === "en" ? "Type any emoji..." : "Ketik emoji bebas..."}
                  className="flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-3 py-1.5 text-sm text-white outline-none focus:border-sky-500/70"
                />
                <button
                  type="button"
                  disabled={!customEmoji.trim()}
                  onClick={() => {
                    onSelect({ kind: "emoji", value: customEmoji.trim() });
                    onClose();
                  }}
                  className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 disabled:opacity-40"
                >
                  {lang === "en" ? "Use" : "Pakai"}
                </button>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(44px,1fr))] gap-2">
                {POPULAR_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      onSelect({ kind: "emoji", value: em });
                      onClose();
                    }}
                    className="flex h-11 items-center justify-center rounded-xl border border-white/5 bg-[#171b28] text-xl transition-transform hover:scale-105 hover:border-white/20"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>
          )}

          {tab === "image" && (
            <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl border border-dashed border-sky-400/50 bg-sky-500/10 text-sky-300">
                <ImagePlus size={28} />
              </div>
              <p className="max-w-xs text-xs text-zinc-400">
                {lang === "en"
                  ? "Import a PNG, SVG, JPG, WEBP, or GIF icon. It will be copied into NumDeck's local icon storage."
                  : "Pilih gambar PNG, SVG, JPG, WEBP, atau GIF. Gambar akan disalin ke folder ikon lokal NumDeck agar tidak rusak jika file asli dipindah."}
              </p>
              <button
                type="button"
                onClick={handleImportImage}
                className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
              >
                {lang === "en" ? "Import Image File..." : "Pilih File Gambar..."}
              </button>
              {error && <p className="text-xs text-rose-400">{error}</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

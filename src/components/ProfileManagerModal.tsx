import { open, save } from "@tauri-apps/plugin-dialog";
import { Copy, FileDown, FileUp, Plus, RefreshCw, Sparkles, Star, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { tauriApi } from "../lib/tauriApi";
import { useDeckStore } from "../store/useDeckStore";
import type { Profile } from "../types/deck";
import { TemplateGalleryView } from "./TemplateGalleryView";

interface ProfileManagerModalProps {
  onClose: () => void;
}

export function ProfileManagerModal({ onClose }: ProfileManagerModalProps) {
  const snapshot = useDeckStore((s) => s.snapshot);
  const applySnapshot = useDeckStore((s) => s.applySnapshot);
  const mutateConfig = useDeckStore((s) => s.mutateConfig);
  const pushToast = useDeckStore((s) => s.pushToast);

  const [viewMode, setViewMode] = useState<"profiles" | "gallery">("profiles");
  const [selectedId, setSelectedId] = useState<string>(
    snapshot?.active_profile_id ?? snapshot?.config.default_profile_id ?? ""
  );
  const [runningApps, setRunningApps] = useState<string[]>([]);
  const [newAppInput, setNewAppInput] = useState("");
  const [loadingApps, setLoadingApps] = useState(false);

  const loadRunningApps = async () => {
    setLoadingApps(true);
    try {
      const apps = await tauriApi.listRunningApps();
      setRunningApps(apps);
    } catch {
      setRunningApps([]);
    } finally {
      setLoadingApps(false);
    }
  };

  useEffect(() => {
    loadRunningApps();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  if (!snapshot) return null;

  const lang = snapshot.config.settings.language;
  const profiles = snapshot.config.profiles;
  const editing = profiles.find((p) => p.id === selectedId) ?? profiles[0];

  const handleCreate = async () => {
    const newId = `profile-${Date.now().toString(36)}`;
    const newProfile: Profile = {
      id: newId,
      name: lang === "en" ? `Profile ${profiles.length + 1}` : `Profil ${profiles.length + 1}`,
      icon: "Layers",
      pages: [
        {
          id: `page-${Date.now().toString(36)}`,
          name: lang === "en" ? "Page 1" : "Halaman 1",
          bindings: {},
        },
      ],
      folders: {},
      linked_apps: [],
    };
    await mutateConfig((cfg) => {
      cfg.profiles.push(newProfile);
    });
    setSelectedId(newId);
    await tauriApi.switchProfile(newId, true);
  };

  const handleDuplicate = async (src: Profile) => {
    const newId = `profile-${Date.now().toString(36)}`;
    const clone: Profile = {
      ...structuredClone(src),
      id: newId,
      name: `${src.name} (Copy)`,
      linked_apps: [],
    };
    await mutateConfig((cfg) => {
      cfg.profiles.push(clone);
    });
    setSelectedId(newId);
  };

  const handleExportTemplate = async (src: Profile) => {
    const slug = src.name
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-|-$/g, "");
    const dest = await save({
      defaultPath: `${slug || "numdeck"}.numdeck-template.json`,
      filters: [{ name: "NumDeck Template", extensions: ["json"] }],
    });
    if (!dest) return;
    try {
      await tauriApi.exportProfileTemplate(src.id, dest);
      pushToast(
        "success",
        lang === "en" ? "Template exported!" : "Template berhasil diekspor!"
      );
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleImportTemplate = async () => {
    const src = await open({
      multiple: false,
      filters: [{ name: "NumDeck Template / Config", extensions: ["json"] }],
    });
    if (!src || Array.isArray(src)) return;
    try {
      const next = await tauriApi.importProfileTemplate(src);
      applySnapshot(next);
      setSelectedId(next.active_profile_id);
      pushToast(
        "success",
        lang === "en" ? "Template imported!" : "Template berhasil diimpor!"
      );
    } catch (err) {
      pushToast("error", String(err));
    }
  };

  const handleDelete = async (id: string) => {
    if (profiles.length <= 1) return;
    await mutateConfig((cfg) => {
      cfg.profiles = cfg.profiles.filter((p) => p.id !== id);
      if (cfg.default_profile_id === id && cfg.profiles[0]) {
        cfg.default_profile_id = cfg.profiles[0].id;
      }
    });
    const fallback = profiles.find((p) => p.id !== id);
    if (fallback) {
      setSelectedId(fallback.id);
      await tauriApi.switchProfile(fallback.id, false);
    }
    pushToast("info", lang === "en" ? "Profile deleted" : "Profil dihapus");
  };

  const addLinkedApp = async (exe: string) => {
    const cleaned = exe.trim().toLowerCase();
    if (!cleaned || !editing) return;
    const finalExe = cleaned.endsWith(".exe") ? cleaned : `${cleaned}.exe`;
    if (editing.linked_apps.some((a) => a.toLowerCase() === finalExe)) return;

    await mutateConfig((cfg) => {
      const p = cfg.profiles.find((x) => x.id === editing.id);
      if (p) p.linked_apps.push(finalExe);
    });
    setNewAppInput("");
  };

  const removeLinkedApp = async (exe: string) => {
    if (!editing) return;
    await mutateConfig((cfg) => {
      const p = cfg.profiles.find((x) => x.id === editing.id);
      if (p) p.linked_apps = p.linked_apps.filter((a) => a !== exe);
    });
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2.5 backdrop-blur-sm sm:p-4"
    >
      <div className="nd-modal-shell flex h-[min(86dvh,640px)] max-h-[92dvh] w-full max-w-[min(94dvw,780px)] flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#121520] shadow-2xl">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3 sm:px-5 sm:py-3.5">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-white">
              {lang === "en" ? "Profile Manager & App Auto-Switch" : "Kelola Profil & Auto-Switch Aplikasi"}
            </h3>
            <p className="text-[11px] text-zinc-400">
              {lang === "en"
                ? "Link Windows .exe apps to automatically switch your Numpad layout when focused."
                : "Tautkan aplikasi Windows (.exe) agar layout Numpad otomatis berganti saat aplikasi dibuka."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="flex items-center rounded-xl border border-white/10 bg-[#0b0d14] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setViewMode("profiles")}
                className={`rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                  viewMode === "profiles"
                    ? "bg-sky-500/20 text-sky-200"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {lang === "en" ? "My Profiles" : "Profil Saya"}
              </button>
              <button
                type="button"
                onClick={() => setViewMode("gallery")}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition-colors ${
                  viewMode === "gallery"
                    ? "bg-sky-500/20 text-sky-200"
                    : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                <Sparkles size={11} />
                <span>{lang === "en" ? "Templates" : "Galeri Template"}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {viewMode === "gallery" ? (
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 text-xs sm:p-5">
            <TemplateGalleryView
              lang={lang}
              onImported={(newId) => {
                setSelectedId(newId);
                setViewMode("profiles");
              }}
            />
          </div>
        ) : (
        <div className="nd-modal-split">
          {/* Left / Top: Profile list */}
          <div className="nd-profile-list-col bg-[#0e1018] p-3">
            <div className="mb-3 flex gap-1.5">
              <button
                type="button"
                onClick={handleCreate}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-sky-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-400"
              >
                <Plus size={14} />
                {lang === "en" ? "New" : "Buat Baru"}
              </button>
              <button
                type="button"
                onClick={handleImportTemplate}
                title={lang === "en" ? "Import Profile Template" : "Import Template Profil"}
                className="flex items-center justify-center gap-1 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25"
              >
                <FileUp size={13} />
                <span>Import</span>
              </button>
            </div>

            <div className="flex-1 space-y-1.5 overflow-y-auto">
              {profiles.map((p) => {
                const isDefault = snapshot.config.default_profile_id === p.id;
                const active = editing?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedId(p.id)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-all ${
                      active
                        ? "border-sky-500/60 bg-sky-500/15 text-white"
                        : "border-white/5 bg-[#141824] text-zinc-300 hover:border-white/15"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 truncate text-xs font-semibold">
                        <span>{p.name}</span>
                        {isDefault && <Star size={11} className="fill-amber-400 text-amber-400" />}
                      </div>
                      <div className="truncate text-[10px] text-zinc-500">
                        {p.pages.length} {lang === "en" ? "pages" : "halaman"}
                        {p.linked_apps.length > 0 ? ` · ${p.linked_apps.join(", ")}` : ""}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right / Bottom: Selected profile details */}
          {editing && (
            <div className="flex min-w-0 flex-1 flex-col space-y-4 overflow-y-auto overscroll-contain p-4 text-xs sm:p-5">
              <div>
                <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  {lang === "en" ? "Profile Name" : "Nama Profil"}
                </label>
                <input
                  type="text"
                  value={editing.name}
                  onChange={(e) =>
                    mutateConfig((cfg) => {
                      const target = cfg.profiles.find((x) => x.id === editing.id);
                      if (target) target.name = e.target.value;
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-3 py-2 text-sm font-semibold text-white outline-none focus:border-sky-500/70"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => tauriApi.switchProfile(editing.id, true)}
                  className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25"
                >
                  {lang === "en" ? "Activate Profile" : "Aktifkan Profil Ini"}
                </button>
                {snapshot.config.default_profile_id !== editing.id && (
                  <button
                    type="button"
                    onClick={() =>
                      mutateConfig((cfg) => {
                        cfg.default_profile_id = editing.id;
                      })
                    }
                    className="flex items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200 hover:bg-amber-500/20"
                  >
                    <Star size={12} />
                    {lang === "en" ? "Set as Default" : "Jadikan Default"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDuplicate(editing)}
                  className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-200 hover:bg-white/10"
                >
                  <Copy size={12} />
                  {lang === "en" ? "Duplicate" : "Duplikat"}
                </button>
                <button
                  type="button"
                  onClick={() => handleExportTemplate(editing)}
                  className="flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 px-3 py-1.5 text-xs text-sky-200 hover:bg-sky-500/20"
                >
                  <FileDown size={12} />
                  Export Template
                </button>
                {profiles.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleDelete(editing.id)}
                    className="ml-auto flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 size={12} />
                    {lang === "en" ? "Delete" : "Hapus"}
                  </button>
                )}
              </div>

              {/* Linked Windows Apps */}
              <div className="rounded-xl border border-white/10 bg-[#0b0d14] p-3.5">
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                    <Sparkles size={13} className="text-sky-400" />
                    <span>
                      {lang === "en"
                        ? "Auto-Switch Trigger Apps (.exe)"
                        : "Aplikasi Pemicu Auto-Switch (.exe)"}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={loadRunningApps}
                    className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-zinc-200"
                  >
                    <RefreshCw size={11} className={loadingApps ? "animate-spin" : ""} />
                    Refresh
                  </button>
                </div>

                {editing.linked_apps.length > 0 ? (
                  <div className="mb-3 flex flex-wrap gap-1.5">
                    {editing.linked_apps.map((app) => (
                      <span
                        key={app}
                        className="flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 font-mono text-[11px] text-sky-200"
                      >
                        {app}
                        <button
                          type="button"
                          onClick={() => removeLinkedApp(app)}
                          className="text-sky-300 hover:text-white"
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="mb-3 text-[11px] text-zinc-500">
                    {lang === "en"
                      ? "No linked apps yet. Add an .exe below to auto-activate this profile."
                      : "Belum ada aplikasi tertaut. Tambahkan .exe di bawah agar profil ini aktif otomatis."}
                  </p>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newAppInput}
                    onChange={(e) => setNewAppInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") addLinkedApp(newAppInput);
                    }}
                    placeholder={
                      lang === "en"
                        ? "e.g. obs64.exe, code.exe, chrome.exe"
                        : "misal: obs64.exe, code.exe, chrome.exe"
                    }
                    className="flex-1 rounded-lg border border-white/10 bg-[#141824] px-2.5 py-1.5 font-mono text-xs text-white outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => addLinkedApp(newAppInput)}
                    className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                  >
                    + Add
                  </button>
                </div>

                {runningApps.length > 0 && (
                  <div className="mt-2.5">
                    <label className="mb-1 block text-[10px] text-zinc-500">
                      {lang === "en"
                        ? "Or pick from currently running Windows apps:"
                        : "Atau pilih dari aplikasi Windows yang sedang berjalan:"}
                    </label>
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        if (e.target.value) {
                          addLinkedApp(e.target.value);
                          e.target.value = "";
                        }
                      }}
                      className="w-full rounded-lg border border-white/10 bg-[#141824] px-2.5 py-1.5 font-mono text-xs text-zinc-200 outline-none"
                    >
                      <option value="">
                        -- {lang === "en" ? "Select running process..." : "Pilih proses berjalan..."} --
                      </option>
                      {runningApps.map((exe) => (
                        <option key={exe} value={exe}>
                          {exe}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        )}
      </div>
    </div>
  );
}

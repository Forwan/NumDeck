import { open } from "@tauri-apps/plugin-dialog";
import { FolderOpen, RefreshCw } from "lucide-react";
import { useState } from "react";
import { tauriApi } from "../lib/tauriApi";
import type {
  Lang,
  ObsCommand,
  ObsFilterInfo,
  ObsMetadata,
  ObsSceneItemInfo,
  ObsSettings,
} from "../types/deck";
import { ObsIcon } from "./ObsIcon";

interface ObsActionEditorProps {
  command: ObsCommand;
  obsSettings: ObsSettings;
  lang: Lang;
  onChange: (command: ObsCommand) => void;
  onToast: (kind: "info" | "success" | "error", message: string) => void;
}

const MONITOR_TYPES = [
  {
    value: "OBS_MONITORING_TYPE_NONE",
    labelEn: "Monitor Off (Stream Only)",
    labelId: "Monitor Mati (Hanya Stream)",
  },
  {
    value: "OBS_MONITORING_TYPE_MONITOR_ONLY",
    labelEn: "Monitor Only (Mute Output)",
    labelId: "Monitor Saja (Mute di Stream)",
  },
  {
    value: "OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT",
    labelEn: "Monitor & Output (Both)",
    labelId: "Monitor & Output (Keduanya)",
  },
] as const;

const MEDIA_ACTIONS = [
  { value: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PLAY_PAUSE", label: "Play / Pause" },
  { value: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART", label: "Restart" },
  { value: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_STOP", label: "Stop" },
  { value: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PLAY", label: "Play" },
  { value: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PAUSE", label: "Pause" },
  { value: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_NEXT", label: "Next" },
  { value: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PREVIOUS", label: "Previous" },
] as const;

function buildDefaultObsCommand(op: ObsCommand["op"], meta: ObsMetadata | null): ObsCommand {
  const firstScene = meta?.scenes[0] ?? "Scene";
  const firstInput = meta?.inputs[0]?.name ?? "Mic/Aux";
  const firstTransition = meta?.transitions[0] ?? "Fade";
  const firstProfile = meta?.profiles[0] ?? "Untitled";
  const firstCollection = meta?.scene_collections[0] ?? "Untitled";
  const firstHotkey = meta?.hotkeys[0] ?? "OBSBasic.Screenshot";

  switch (op) {
    case "switch_scene":
      return { op, scene_name: firstScene };
    case "set_preview_scene":
      return { op, scene_name: firstScene };
    case "trigger_transition":
      return { op };
    case "toggle_studio_mode":
      return { op };
    case "set_transition":
      return { op, transition_name: firstTransition, duration_ms: 300 };
    case "toggle_stream":
      return { op };
    case "start_stream":
      return { op };
    case "stop_stream":
      return { op };
    case "toggle_record":
      return { op };
    case "start_record":
      return { op };
    case "stop_record":
      return { op };
    case "toggle_record_pause":
      return { op };
    case "split_record_file":
      return { op };
    case "create_record_chapter":
      return { op, chapter_name: null };
    case "toggle_replay_buffer":
      return { op };
    case "save_replay_buffer":
      return { op };
    case "toggle_virtual_cam":
      return { op };
    case "toggle_input_mute":
      return { op, input_name: firstInput };
    case "set_input_mute":
      return { op, input_name: firstInput, muted: true };
    case "adjust_input_volume":
      return { op, input_name: firstInput, delta_db: 2.0 };
    case "set_input_volume":
      return { op, input_name: firstInput, volume_db: 0.0 };
    case "set_input_monitor_type":
      return {
        op,
        input_name: firstInput,
        monitor_type: "OBS_MONITORING_TYPE_MONITOR_AND_OUTPUT",
      };
    case "toggle_scene_item":
      return { op, scene_name: "", item_name: "Webcam" };
    case "set_scene_item_enabled":
      return { op, scene_name: "", item_name: "Webcam", enabled: true };
    case "toggle_source_filter":
      return { op, source_name: firstInput, filter_name: "" };
    case "set_source_filter_enabled":
      return { op, source_name: firstInput, filter_name: "", enabled: true };
    case "media_action":
      return {
        op,
        input_name: firstInput,
        media_action: "OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PLAY_PAUSE",
      };
    case "refresh_browser_source":
      return { op, input_name: firstInput };
    case "set_text_source":
      return { op, input_name: firstInput, text: "" };
    case "take_source_screenshot":
      return { op, source_name: "", file_path: null };
    case "switch_profile":
      return { op, profile_name: firstProfile };
    case "switch_scene_collection":
      return { op, collection_name: firstCollection };
    case "trigger_hotkey":
      return { op, hotkey_name: firstHotkey };
    case "raw_request":
      return { op, request_type: "BroadcastCustomEvent", request_data_json: '{"eventData":{}}' };
  }
}

export function ObsActionEditor({
  command,
  obsSettings,
  lang,
  onChange,
  onToast,
}: ObsActionEditorProps) {
  const [meta, setMeta] = useState<ObsMetadata | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [sceneItems, setSceneItems] = useState<ObsSceneItemInfo[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [filters, setFilters] = useState<ObsFilterInfo[]>([]);
  const [loadingFilters, setLoadingFilters] = useState(false);
  const [hotkeySearch, setHotkeySearch] = useState("");

  const syncObs = async () => {
    setSyncing(true);
    try {
      const data = await tauriApi.getObsMetadata(obsSettings);
      setMeta(data);
      onToast(
        "success",
        lang === "en"
          ? `Synced OBS ${data.obs_version} (${data.scenes.length} scenes, ${data.inputs.length} inputs)`
          : `Tersinkron OBS ${data.obs_version} (${data.scenes.length} scene, ${data.inputs.length} input)`
      );
    } catch (err) {
      onToast("error", String(err));
    } finally {
      setSyncing(false);
    }
  };

  const loadSceneItems = async (sceneName: string) => {
    setLoadingItems(true);
    try {
      const list = await tauriApi.getObsSceneItems(obsSettings, sceneName);
      setSceneItems(list);
      onToast(
        "success",
        lang === "en"
          ? `Loaded ${list.length} sources from ${sceneName || "Active Scene"}`
          : `Memuat ${list.length} source dari ${sceneName || "Scene Aktif"}`
      );
    } catch (err) {
      onToast("error", String(err));
    } finally {
      setLoadingItems(false);
    }
  };

  const loadSourceFilters = async (sourceName: string) => {
    setLoadingFilters(true);
    try {
      const list = await tauriApi.getObsSourceFilters(obsSettings, sourceName);
      setFilters(list);
      onToast(
        "success",
        lang === "en"
          ? `Loaded ${list.length} filters`
          : `Memuat ${list.length} filter`
      );
    } catch (err) {
      onToast("error", String(err));
    } finally {
      setLoadingFilters(false);
    }
  };

  const browseScreenshotFolder = async () => {
    const picked = await open({ multiple: false, directory: true });
    if (!picked || Array.isArray(picked)) return;
    if (command.op === "take_source_screenshot") {
      onChange({ ...command, file_path: picked });
    }
  };

  const allSourceTargets = meta
    ? Array.from(new Set([...meta.scenes, ...meta.inputs.map((i) => i.name)]))
    : [];

  const filteredHotkeys = meta
    ? meta.hotkeys.filter((h) =>
        hotkeySearch.trim() ? h.toLowerCase().includes(hotkeySearch.trim().toLowerCase()) : true
      )
    : [];

  return (
    <div className="space-y-2">
      {/* Header + Command Selector + 1-Click Sync OBS */}
      <div className="flex items-center gap-1.5">
        <div
          title="OBS Studio WebSocket v5"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-rose-500/35 bg-rose-500/15 text-rose-300"
        >
          <ObsIcon size={15} />
        </div>
        <select
          value={command.op}
          onChange={(e) => onChange(buildDefaultObsCommand(e.target.value as ObsCommand["op"], meta))}
          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none focus:border-sky-500/60"
        >
          <optgroup label={lang === "en" ? "Scenes & Studio Mode" : "Scene & Studio Mode"} className="bg-[#0e111a]">
            <option value="switch_scene">
              {lang === "en" ? "Switch Program Scene" : "Ganti Scene Live (Program)"}
            </option>
            <option value="set_preview_scene">
              {lang === "en" ? "Set Preview Scene (Studio Mode)" : "Pilih Scene Preview (Studio Mode)"}
            </option>
            <option value="trigger_transition">
              {lang === "en" ? "Trigger Studio Transition (Cut)" : "Jalankan Transisi Studio (Cut)"}
            </option>
            <option value="toggle_studio_mode">
              {lang === "en" ? "Toggle Studio Mode" : "Toggle Studio Mode"}
            </option>
            <option value="set_transition">
              {lang === "en" ? "Set Scene Transition & Duration" : "Ganti Efek Transisi & Durasi"}
            </option>
          </optgroup>

          <optgroup label={lang === "en" ? "Streaming & Recording" : "Live Stream & Rekaman"} className="bg-[#0e111a]">
            <option value="toggle_stream">Toggle Streaming (Live / Stop)</option>
            <option value="start_stream">Start Streaming</option>
            <option value="stop_stream">Stop Streaming</option>
            <option value="toggle_record">Toggle Recording</option>
            <option value="start_record">Start Recording</option>
            <option value="stop_record">Stop Recording</option>
            <option value="toggle_record_pause">
              {lang === "en" ? "Pause / Resume Recording" : "Jeda / Lanjut Rekaman"}
            </option>
            <option value="split_record_file">
              {lang === "en" ? "Split Recording File (OBS 30+)" : "Pisah File Rekaman (OBS 30+)"}
            </option>
            <option value="create_record_chapter">
              {lang === "en" ? "Add Recording Chapter Marker" : "Tambah Penanda Chapter Rekaman"}
            </option>
          </optgroup>

          <optgroup label={lang === "en" ? "Replay Buffer & Virtual Cam" : "Replay Clip & Virtual Cam"} className="bg-[#0e111a]">
            <option value="save_replay_buffer">
              {lang === "en" ? "Save Replay Clip" : "Simpan Klip Replay"}
            </option>
            <option value="toggle_replay_buffer">Toggle Replay Buffer</option>
            <option value="toggle_virtual_cam">Toggle Virtual Camera</option>
          </optgroup>

          <optgroup label={lang === "en" ? "OBS Audio Mixer" : "Mixer Audio OBS"} className="bg-[#0e111a]">
            <option value="toggle_input_mute">
              {lang === "en" ? "Toggle Audio Input Mute" : "Toggle Mute Audio OBS"}
            </option>
            <option value="set_input_mute">
              {lang === "en" ? "Set Audio Input Mute (On / Off)" : "Atur Mute Audio (Mati / Nyala)"}
            </option>
            <option value="adjust_input_volume">
              {lang === "en" ? "Adjust Input Volume (± dB)" : "Naik / Turun Volume Audio (± dB)"}
            </option>
            <option value="set_input_volume">
              {lang === "en" ? "Set Exact Input Volume (dB)" : "Atur Volume Pasti (dB)"}
            </option>
            <option value="set_input_monitor_type">
              {lang === "en" ? "Set Audio Monitoring Mode" : "Ubah Mode Monitor Audio"}
            </option>
          </optgroup>

          <optgroup label={lang === "en" ? "Sources, Filters, Media & Text" : "Source, Filter, Media & Teks"} className="bg-[#0e111a]">
            <option value="toggle_scene_item">
              {lang === "en" ? "Toggle Source Visibility" : "Toggle Tampil / Sembunyi Source"}
            </option>
            <option value="set_scene_item_enabled">
              {lang === "en" ? "Show / Hide Source (Explicit)" : "Tampilkan / Sembunyikan Source"}
            </option>
            <option value="toggle_source_filter">
              {lang === "en" ? "Toggle Source / Scene Filter" : "Toggle Filter Source / Scene"}
            </option>
            <option value="set_source_filter_enabled">
              {lang === "en" ? "Enable / Disable Filter" : "Aktifkan / Matikan Filter"}
            </option>
            <option value="media_action">
              {lang === "en" ? "Media Source Control (Play/Restart/Stop)" : "Kontrol Media Source (Play/Restart/Stop)"}
            </option>
            <option value="refresh_browser_source">
              {lang === "en" ? "Refresh Browser Source (Alerts / Chat)" : "Refresh Browser Source (Alert / Chat)"}
            </option>
            <option value="set_text_source">
              {lang === "en" ? "Update Text Source Live" : "Ubah Teks Source Live"}
            </option>
            <option value="take_source_screenshot">
              {lang === "en" ? "Save Source / Scene Screenshot" : "Simpan Screenshot Scene / Source"}
            </option>
          </optgroup>

          <optgroup label={lang === "en" ? "Profiles, Collections & Hotkeys" : "Profil, Koleksi & Hotkey"} className="bg-[#0e111a]">
            <option value="switch_profile">
              {lang === "en" ? "Switch OBS Profile" : "Ganti Profil OBS"}
            </option>
            <option value="switch_scene_collection">
              {lang === "en" ? "Switch Scene Collection" : "Ganti Koleksi Scene"}
            </option>
            <option value="trigger_hotkey">
              {lang === "en" ? "Trigger OBS / Plugin Hotkey" : "Jalankan Hotkey OBS / Plugin"}
            </option>
            <option value="raw_request">
              {lang === "en" ? "Custom OBS WebSocket v5 Request (JSON)" : "Custom Request OBS WS v5 (JSON)"}
            </option>
          </optgroup>
        </select>

        <button
          type="button"
          onClick={syncObs}
          disabled={syncing}
          title={
            lang === "en"
              ? "Load live Scenes, Inputs, Transitions, Profiles & Hotkeys from OBS"
              : "Muat daftar Scene, Input Audio, Transisi, Profil & Hotkey langsung dari OBS"
          }
          className="flex shrink-0 items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
        >
          <RefreshCw size={12} className={syncing ? "animate-spin" : ""} />
          <span>{lang === "en" ? "Sync OBS" : "Sync OBS"}</span>
        </button>
      </div>

      {/* Synced status badge */}
      {meta && (
        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-emerald-300/90">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
          <span>
            OBS {meta.obs_version} • {meta.scenes.length}{" "}
            {lang === "en" ? "scenes" : "scene"} • {meta.inputs.length}{" "}
            {lang === "en" ? "inputs" : "input"}
            {meta.current_scene ? ` • Live: ${meta.current_scene}` : ""}
          </span>
        </div>
      )}

      {/* ── Switch Scene / Set Preview Scene ── */}
      {(command.op === "switch_scene" || command.op === "set_preview_scene") && (
        <div className="flex gap-1.5">
          <input
            type="text"
            value={command.scene_name}
            onChange={(e) => onChange({ ...command, scene_name: e.target.value })}
            placeholder={lang === "en" ? "OBS Scene Name" : "Nama Scene OBS"}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
          />
          {meta && meta.scenes.length > 0 && (
            <select
              value={meta.scenes.includes(command.scene_name) ? command.scene_name : ""}
              onChange={(e) => e.target.value && onChange({ ...command, scene_name: e.target.value })}
              className="max-w-[165px] rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 text-xs text-white outline-none"
            >
              <option value="">{lang === "en" ? "Pick scene..." : "Pilih scene..."}</option>
              {meta.scenes.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* ── Set Transition ── */}
      {command.op === "set_transition" && (
        <div className="space-y-1.5">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={command.transition_name}
              onChange={(e) => onChange({ ...command, transition_name: e.target.value })}
              placeholder={lang === "en" ? "Transition Name (e.g. Fade, Cut, Stinger)" : "Nama Transisi (Fade, Cut, Stinger)"}
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
            />
            {meta && meta.transitions.length > 0 && (
              <select
                value={meta.transitions.includes(command.transition_name) ? command.transition_name : ""}
                onChange={(e) =>
                  e.target.value && onChange({ ...command, transition_name: e.target.value })
                }
                className="max-w-[150px] rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 text-xs text-white outline-none"
              >
                <option value="">{lang === "en" ? "Pick..." : "Pilih..."}</option>
                {meta.transitions.map((tr) => (
                  <option key={tr} value={tr}>
                    {tr}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] text-zinc-400">
              {lang === "en" ? "Duration (ms):" : "Durasi (ms):"}
            </span>
            <input
              type="number"
              min={0}
              max={10000}
              step={50}
              value={command.duration_ms ?? ""}
              onChange={(e) =>
                onChange({
                  ...command,
                  duration_ms: e.target.value ? Math.max(0, Number(e.target.value) || 0) : null,
                })
              }
              placeholder="300"
              className="w-20 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1 font-mono text-xs text-white outline-none"
            />
            {[150, 300, 500, 800].map((ms) => (
              <button
                key={ms}
                type="button"
                onClick={() => onChange({ ...command, duration_ms: ms })}
                className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${
                  command.duration_ms === ms
                    ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                    : "border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {ms}ms
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ── Create Record Chapter ── */}
      {command.op === "create_record_chapter" && (
        <input
          type="text"
          value={command.chapter_name ?? ""}
          onChange={(e) =>
            onChange({
              ...command,
              chapter_name: e.target.value ? e.target.value : null,
            })
          }
          placeholder={
            lang === "en"
              ? "Chapter name (optional — OBS auto-names if blank)"
              : "Nama chapter (opsional — kosong = otomatis oleh OBS)"
          }
          className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
        />
      )}

      {/* ── OBS Audio Inputs: Toggle / Set Mute / Adjust dB / Set dB / Monitor ── */}
      {(command.op === "toggle_input_mute" ||
        command.op === "set_input_mute" ||
        command.op === "adjust_input_volume" ||
        command.op === "set_input_volume" ||
        command.op === "set_input_monitor_type" ||
        command.op === "media_action" ||
        command.op === "refresh_browser_source" ||
        command.op === "set_text_source") && (
        <div className="space-y-1.5">
          <div className="flex gap-1.5">
            <input
              type="text"
              value={command.input_name}
              onChange={(e) => onChange({ ...command, input_name: e.target.value })}
              placeholder={
                command.op === "refresh_browser_source"
                  ? lang === "en"
                    ? "Browser Source Name (e.g. Alerts / Chat)"
                    : "Nama Browser Source (misal: Saweria / Alerts)"
                  : command.op === "set_text_source"
                  ? lang === "en"
                    ? "Text Source Name (GDI+ / FreeType)"
                    : "Nama Text Source (GDI+ / FreeType)"
                  : command.op === "media_action"
                  ? lang === "en"
                    ? "Media Source Name (e.g. Intro Video)"
                    : "Nama Media Source (misal: Video Intro)"
                  : lang === "en"
                  ? "OBS Input Name (e.g. Mic/Aux, Desktop Audio)"
                  : "Nama Input Audio OBS (misal: Mic/Aux, Desktop Audio)"
              }
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
            />
            {meta && meta.inputs.length > 0 && (
              <select
                value={meta.inputs.some((i) => i.name === command.input_name) ? command.input_name : ""}
                onChange={(e) => e.target.value && onChange({ ...command, input_name: e.target.value })}
                className="max-w-[165px] rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 text-xs text-white outline-none"
              >
                <option value="">{lang === "en" ? "Pick input..." : "Pilih input..."}</option>
                {meta.inputs.map((inp) => (
                  <option key={inp.name} value={inp.name}>
                    {inp.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {command.op === "set_input_mute" && (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onChange({ ...command, muted: true })}
                className={`flex-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  command.muted
                    ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                {lang === "en" ? "Force Mute" : "Paksa Mute"}
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...command, muted: false })}
                className={`flex-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  !command.muted
                    ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-200"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                {lang === "en" ? "Force Unmute" : "Paksa Unmute"}
              </button>
            </div>
          )}

          {command.op === "adjust_input_volume" && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-zinc-400">Delta dB:</span>
              <input
                type="number"
                min={-30}
                max={30}
                step={0.5}
                value={command.delta_db}
                onChange={(e) =>
                  onChange({ ...command, delta_db: Number(e.target.value) || 0 })
                }
                className="w-20 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1 font-mono text-xs text-white outline-none"
              />
              {[-5, -2, -1, 1, 2, 5].map((db) => (
                <button
                  key={db}
                  type="button"
                  onClick={() => onChange({ ...command, delta_db: db })}
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${
                    command.delta_db === db
                      ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                      : "border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {db > 0 ? `+${db}` : db} dB
                </button>
              ))}
            </div>
          )}

          {command.op === "set_input_volume" && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] text-zinc-400">Target dB:</span>
              <input
                type="number"
                min={-100}
                max={26}
                step={1}
                value={command.volume_db}
                onChange={(e) =>
                  onChange({ ...command, volume_db: Number(e.target.value) || 0 })
                }
                className="w-20 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1 font-mono text-xs text-white outline-none"
              />
              {[0, -6, -12, -18, -30].map((db) => (
                <button
                  key={db}
                  type="button"
                  onClick={() => onChange({ ...command, volume_db: db })}
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] ${
                    command.volume_db === db
                      ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                      : "border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {db} dB
                </button>
              ))}
            </div>
          )}

          {command.op === "set_input_monitor_type" && (
            <select
              value={command.monitor_type}
              onChange={(e) => onChange({ ...command, monitor_type: e.target.value })}
              className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
            >
              {MONITOR_TYPES.map((m) => (
                <option key={m.value} value={m.value}>
                  {lang === "en" ? m.labelEn : m.labelId}
                </option>
              ))}
            </select>
          )}

          {command.op === "media_action" && (
            <div className="flex flex-wrap gap-1">
              {MEDIA_ACTIONS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => onChange({ ...command, media_action: m.value })}
                  className={`rounded-md border px-2 py-1 text-[11px] font-medium ${
                    command.media_action === m.value
                      ? "border-violet-400/60 bg-violet-500/20 text-violet-200"
                      : "border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          )}

          {command.op === "set_text_source" && (
            <input
              type="text"
              value={command.text}
              onChange={(e) => onChange({ ...command, text: e.target.value })}
              placeholder={
                lang === "en"
                  ? "New live text content (e.g. BRB in 5 mins!)"
                  : "Isi teks baru (misal: BRB 5 menit ya!)"
              }
              className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
            />
          )}
        </div>
      )}

      {/* ── Toggle / Explicit Scene Item Visibility ── */}
      {(command.op === "toggle_scene_item" || command.op === "set_scene_item_enabled") && (
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <div className="flex gap-1">
              <input
                type="text"
                value={command.scene_name}
                onChange={(e) => onChange({ ...command, scene_name: e.target.value })}
                placeholder={
                  lang === "en" ? "Scene (blank = Active Scene)" : "Scene (kosong = Scene Aktif)"
                }
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 text-xs text-white outline-none"
              />
              {meta && meta.scenes.length > 0 && (
                <select
                  value={command.scene_name}
                  onChange={(e) => onChange({ ...command, scene_name: e.target.value })}
                  className="w-8 rounded-lg border border-white/10 bg-[#0b0d14] px-1 py-1.5 text-xs text-white outline-none"
                  title={lang === "en" ? "Pick scene" : "Pilih scene"}
                >
                  <option value="">{lang === "en" ? "★ Active Scene" : "★ Scene Aktif"}</option>
                  {meta.scenes.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex gap-1">
              <input
                type="text"
                value={command.item_name}
                onChange={(e) => onChange({ ...command, item_name: e.target.value })}
                placeholder={lang === "en" ? "Source / Item Name" : "Nama Source / Item"}
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={() => loadSceneItems(command.scene_name)}
                disabled={loadingItems}
                title={lang === "en" ? "Load sources in this scene" : "Muat daftar source di scene ini"}
                className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-zinc-200 hover:bg-white/10"
              >
                <RefreshCw size={11} className={loadingItems ? "animate-spin" : ""} />
              </button>
            </div>
          </div>

          {sceneItems.length > 0 && (
            <select
              value={sceneItems.some((i) => i.source_name === command.item_name) ? command.item_name : ""}
              onChange={(e) => e.target.value && onChange({ ...command, item_name: e.target.value })}
              className="w-full rounded-lg border border-emerald-500/30 bg-[#0b0d14] px-2.5 py-1 text-xs text-emerald-100 outline-none"
            >
              <option value="">
                {lang === "en" ? "Pick loaded scene source..." : "Pilih source dari scene..."}
              </option>
              {sceneItems.map((it) => (
                <option key={it.id} value={it.source_name}>
                  {it.source_name} ({it.enabled ? "ON" : "OFF"})
                </option>
              ))}
            </select>
          )}

          {command.op === "set_scene_item_enabled" && (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onChange({ ...command, enabled: true })}
                className={`flex-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  command.enabled
                    ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-200"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                {lang === "en" ? "Show Source" : "Tampilkan Source"}
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...command, enabled: false })}
                className={`flex-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  !command.enabled
                    ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                {lang === "en" ? "Hide Source" : "Sembunyikan Source"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Toggle / Explicit Source Filter ── */}
      {(command.op === "toggle_source_filter" || command.op === "set_source_filter_enabled") && (
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-1.5">
            <div className="flex gap-1">
              <input
                type="text"
                value={command.source_name}
                onChange={(e) => onChange({ ...command, source_name: e.target.value })}
                placeholder={lang === "en" ? "Source / Scene Name" : "Nama Source / Scene"}
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 text-xs text-white outline-none"
              />
              {allSourceTargets.length > 0 && (
                <select
                  value={allSourceTargets.includes(command.source_name) ? command.source_name : ""}
                  onChange={(e) => onChange({ ...command, source_name: e.target.value })}
                  className="w-8 rounded-lg border border-white/10 bg-[#0b0d14] px-1 py-1.5 text-xs text-white outline-none"
                  title={lang === "en" ? "Pick source/scene" : "Pilih source/scene"}
                >
                  <option value="">{lang === "en" ? "★ Active Scene" : "★ Scene Aktif"}</option>
                  {allSourceTargets.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="flex gap-1">
              <input
                type="text"
                value={command.filter_name}
                onChange={(e) => onChange({ ...command, filter_name: e.target.value })}
                placeholder={lang === "en" ? "Filter Name (e.g. Blur)" : "Nama Filter (misal: Blur)"}
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={() => loadSourceFilters(command.source_name)}
                disabled={loadingFilters}
                title={lang === "en" ? "Load filters on this source" : "Muat daftar filter pada source ini"}
                className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[10px] text-zinc-200 hover:bg-white/10"
              >
                <RefreshCw size={11} className={loadingFilters ? "animate-spin" : ""} />
              </button>
            </div>
          </div>

          {filters.length > 0 && (
            <select
              value={filters.some((f) => f.name === command.filter_name) ? command.filter_name : ""}
              onChange={(e) => e.target.value && onChange({ ...command, filter_name: e.target.value })}
              className="w-full rounded-lg border border-emerald-500/30 bg-[#0b0d14] px-2.5 py-1 text-xs text-emerald-100 outline-none"
            >
              <option value="">
                {lang === "en" ? "Pick loaded filter..." : "Pilih filter..."}
              </option>
              {filters.map((f) => (
                <option key={f.name} value={f.name}>
                  {f.name} ({f.enabled ? "ON" : "OFF"})
                </option>
              ))}
            </select>
          )}

          {command.op === "set_source_filter_enabled" && (
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => onChange({ ...command, enabled: true })}
                className={`flex-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  command.enabled
                    ? "border-emerald-500/60 bg-emerald-500/20 text-emerald-200"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                {lang === "en" ? "Enable Filter" : "Aktifkan Filter"}
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...command, enabled: false })}
                className={`flex-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                  !command.enabled
                    ? "border-rose-500/60 bg-rose-500/20 text-rose-200"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                {lang === "en" ? "Disable Filter" : "Matikan Filter"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Take Source Screenshot ── */}
      {command.op === "take_source_screenshot" && (
        <div className="grid grid-cols-2 gap-1.5">
          <div className="flex gap-1">
            <input
              type="text"
              value={command.source_name}
              onChange={(e) => onChange({ ...command, source_name: e.target.value })}
              placeholder={
                lang === "en" ? "Source/Scene (blank = Live Scene)" : "Source/Scene (kosong = Live)"
              }
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 text-xs text-white outline-none"
            />
            {allSourceTargets.length > 0 && (
              <select
                value={command.source_name}
                onChange={(e) => onChange({ ...command, source_name: e.target.value })}
                className="w-8 rounded-lg border border-white/10 bg-[#0b0d14] px-1 py-1.5 text-xs text-white outline-none"
              >
                <option value="">{lang === "en" ? "★ Live Scene" : "★ Scene Live"}</option>
                {allSourceTargets.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="flex gap-1">
            <input
              type="text"
              value={command.file_path ?? ""}
              onChange={(e) =>
                onChange({ ...command, file_path: e.target.value ? e.target.value : null })
              }
              placeholder={
                lang === "en" ? "Folder (blank = Pictures\\NumDeck OBS)" : "Folder (kosong = Pictures\\NumDeck OBS)"
              }
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 text-xs text-white outline-none"
            />
            <button
              type="button"
              onClick={browseScreenshotFolder}
              className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-zinc-300 hover:bg-white/10"
              title={lang === "en" ? "Choose output folder" : "Pilih folder simpan"}
            >
              <FolderOpen size={12} />
            </button>
          </div>
        </div>
      )}

      {/* ── Switch Profile ── */}
      {command.op === "switch_profile" && (
        <div className="flex gap-1.5">
          <input
            type="text"
            value={command.profile_name}
            onChange={(e) => onChange({ ...command, profile_name: e.target.value })}
            placeholder={lang === "en" ? "OBS Profile Name" : "Nama Profil OBS"}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
          />
          {meta && meta.profiles.length > 0 && (
            <select
              value={meta.profiles.includes(command.profile_name) ? command.profile_name : ""}
              onChange={(e) =>
                e.target.value && onChange({ ...command, profile_name: e.target.value })
              }
              className="max-w-[165px] rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 text-xs text-white outline-none"
            >
              <option value="">{lang === "en" ? "Pick profile..." : "Pilih profil..."}</option>
              {meta.profiles.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* ── Switch Scene Collection ── */}
      {command.op === "switch_scene_collection" && (
        <div className="flex gap-1.5">
          <input
            type="text"
            value={command.collection_name}
            onChange={(e) => onChange({ ...command, collection_name: e.target.value })}
            placeholder={lang === "en" ? "OBS Scene Collection Name" : "Nama Koleksi Scene OBS"}
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 text-xs text-white outline-none"
          />
          {meta && meta.scene_collections.length > 0 && (
            <select
              value={
                meta.scene_collections.includes(command.collection_name)
                  ? command.collection_name
                  : ""
              }
              onChange={(e) =>
                e.target.value && onChange({ ...command, collection_name: e.target.value })
              }
              className="max-w-[165px] rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1.5 text-xs text-white outline-none"
            >
              <option value="">{lang === "en" ? "Pick collection..." : "Pilih koleksi..."}</option>
              {meta.scene_collections.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>
      )}

      {/* ── Trigger Hotkey ── */}
      {command.op === "trigger_hotkey" && (
        <div className="space-y-1.5">
          <input
            type="text"
            value={command.hotkey_name}
            onChange={(e) => onChange({ ...command, hotkey_name: e.target.value })}
            placeholder={
              lang === "en"
                ? "OBS Hotkey Name (e.g. OBSBasic.Screenshot)"
                : "Nama Hotkey OBS (misal: OBSBasic.Screenshot)"
            }
            className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 font-mono text-xs text-white outline-none"
          />
          {meta && meta.hotkeys.length > 0 && (
            <div className="flex gap-1.5">
              <input
                type="text"
                value={hotkeySearch}
                onChange={(e) => setHotkeySearch(e.target.value)}
                placeholder={lang === "en" ? "Filter hotkeys..." : "Cari hotkey..."}
                className="w-32 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1 text-[11px] text-zinc-200 outline-none"
              />
              <select
                value={meta.hotkeys.includes(command.hotkey_name) ? command.hotkey_name : ""}
                onChange={(e) =>
                  e.target.value && onChange({ ...command, hotkey_name: e.target.value })
                }
                className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#0b0d14] px-2 py-1 font-mono text-[11px] text-white outline-none"
              >
                <option value="">
                  {lang === "en"
                    ? `Pick hotkey (${filteredHotkeys.length})...`
                    : `Pilih hotkey (${filteredHotkeys.length})...`}
                </option>
                {filteredHotkeys.slice(0, 200).map((hk) => (
                  <option key={hk} value={hk}>
                    {hk}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* ── Custom Raw WebSocket v5 Request ── */}
      {command.op === "raw_request" && (
        <div className="space-y-1.5">
          <input
            type="text"
            value={command.request_type}
            onChange={(e) => onChange({ ...command, request_type: e.target.value })}
            placeholder="Request Type (e.g. CallVendorRequest, SetCurrentProgramScene)"
            className="w-full rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 font-mono text-xs text-white outline-none"
          />
          <textarea
            rows={2}
            value={command.request_data_json ?? ""}
            onChange={(e) =>
              onChange({
                ...command,
                request_data_json: e.target.value ? e.target.value : null,
              })
            }
            placeholder='{"vendorName":"aitum-vertical-canvas","requestType":"toggle_backtrack"}'
            className="w-full resize-none rounded-lg border border-white/10 bg-[#0b0d14] px-2.5 py-1.5 font-mono text-[11px] text-zinc-200 outline-none"
          />
        </div>
      )}
    </div>
  );
}

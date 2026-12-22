import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import type { Action, Lang, MultiActionStep } from "../types/deck";
import { HotkeyRecorder } from "./HotkeyRecorder";

interface MultiActionEditorProps {
  steps: MultiActionStep[];
  lang: Lang;
  onChange: (steps: MultiActionStep[]) => void;
}

const STEP_PRESETS: { value: string; labelId: string; labelEn: string; make: () => Action }[] = [
  {
    value: "hotkey",
    labelId: "Hotkey",
    labelEn: "Hotkey",
    make: () => ({ type: "hotkey", keys: ["Ctrl", "C"] }),
  },
  {
    value: "text_snippet",
    labelId: "Ketik Teks",
    labelEn: "Text Snippet",
    make: () => ({ type: "text_snippet", text: "", mode: "clipboard_paste" }),
  },
  {
    value: "open_app",
    labelId: "Buka Aplikasi",
    labelEn: "Open App",
    make: () => ({ type: "open_app", path: "", args: [], working_dir: null }),
  },
  {
    value: "open_url",
    labelId: "Buka Website",
    labelEn: "Open URL",
    make: () => ({ type: "open_url", url: "https://" }),
  },
  {
    value: "media_control",
    labelId: "Kontrol Media",
    labelEn: "Media Control",
    make: () => ({ type: "media_control", command: "play_pause" }),
  },
  {
    value: "audio_control",
    labelId: "Mute Mic / Audio",
    labelEn: "Mic / Audio",
    make: () => ({ type: "audio_control", command: "toggle_mic_mute", step: null, value: null }),
  },
  {
    value: "shell_command",
    labelId: "Perintah Terminal",
    labelEn: "Shell Command",
    make: () => ({ type: "shell_command", shell: "power_shell", command: "", hidden: true }),
  },
  {
    value: "obs_action",
    labelId: "OBS Studio",
    labelEn: "OBS Studio",
    make: () => ({ type: "obs_action", command: { op: "toggle_record" } }),
  },
  {
    value: "play_sound",
    labelId: "Putar SFX",
    labelEn: "Play Sound",
    make: () => ({ type: "play_sound", file_path: "", volume: 0.85, stop_previous: false }),
  },
];

export function MultiActionEditor({ steps, lang, onChange }: MultiActionEditorProps) {
  const updateStep = (idx: number, patch: Partial<MultiActionStep>) => {
    const next = steps.map((s, i) => (i === idx ? { ...s, ...patch } : s));
    onChange(next);
  };

  const moveStep = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= steps.length) return;
    const next = [...steps];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    onChange(next);
  };

  const removeStep = (idx: number) => {
    onChange(steps.filter((_, i) => i !== idx));
  };

  const addStep = () => {
    onChange([
      ...steps,
      {
        action: { type: "hotkey", keys: [] },
        delay_ms: 150,
      },
    ]);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium text-zinc-400">
          {lang === "en" ? "Action Sequence" : "Urutan Aksi"} ({steps.length})
        </span>
        <button
          type="button"
          onClick={addStep}
          className="flex items-center gap-1 rounded-lg bg-fuchsia-500/20 px-2.5 py-1 text-[11px] font-semibold text-fuchsia-200 hover:bg-fuchsia-500/30"
        >
          <Plus size={12} />
          {lang === "en" ? "Add Step" : "Tambah Langkah"}
        </button>
      </div>

      <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
        {steps.map((step, idx) => (
          <div
            key={idx}
            className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 bg-[#0b0d14] p-2 text-xs"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-fuchsia-500/20 font-mono text-[10px] font-bold text-fuchsia-300">
              {idx + 1}
            </span>

            <select
              value={step.action.type}
              onChange={(e) => {
                const preset = STEP_PRESETS.find((p) => p.value === e.target.value);
                if (preset) updateStep(idx, { action: preset.make() });
              }}
              className="rounded border border-white/10 bg-[#141824] px-2 py-1 text-xs text-zinc-100 outline-none"
            >
              {STEP_PRESETS.map((p) => (
                <option key={p.value} value={p.value} className="bg-[#141824]">
                  {lang === "en" ? p.labelEn : p.labelId}
                </option>
              ))}
            </select>

            <div className="min-w-[160px] flex-1">
              {step.action.type === "hotkey" && (
                <HotkeyRecorder
                  keys={step.action.keys}
                  lang={lang}
                  onChange={(keys) => updateStep(idx, { action: { type: "hotkey", keys } })}
                />
              )}
              {step.action.type === "text_snippet" && (
                <input
                  type="text"
                  value={step.action.text}
                  onChange={(e) =>
                    updateStep(idx, {
                      action: { ...step.action, text: e.target.value } as Action,
                    })
                  }
                  placeholder={lang === "en" ? "Text..." : "Teks..."}
                  className="w-full rounded border border-white/10 bg-[#141824] px-2 py-1 text-xs text-zinc-100 outline-none"
                />
              )}
              {step.action.type === "open_app" && (
                <input
                  type="text"
                  value={step.action.path}
                  onChange={(e) =>
                    updateStep(idx, {
                      action: { ...step.action, path: e.target.value } as Action,
                    })
                  }
                  placeholder="notepad.exe"
                  className="w-full rounded border border-white/10 bg-[#141824] px-2 py-1 text-xs text-zinc-100 outline-none"
                />
              )}
              {step.action.type === "open_url" && (
                <input
                  type="text"
                  value={step.action.url}
                  onChange={(e) =>
                    updateStep(idx, { action: { type: "open_url", url: e.target.value } })
                  }
                  placeholder="https://..."
                  className="w-full rounded border border-white/10 bg-[#141824] px-2 py-1 text-xs text-zinc-100 outline-none"
                />
              )}
              {step.action.type === "media_control" && (
                <select
                  value={step.action.command}
                  onChange={(e) =>
                    updateStep(idx, {
                      action: {
                        type: "media_control",
                        command: e.target.value as "play_pause" | "next" | "previous" | "stop",
                      },
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#141824] px-2 py-1 text-xs text-zinc-100 outline-none"
                >
                  <option value="play_pause">Play / Pause</option>
                  <option value="next">Next Track</option>
                  <option value="previous">Previous Track</option>
                  <option value="stop">Stop</option>
                </select>
              )}
              {step.action.type === "audio_control" && (
                <select
                  value={step.action.command}
                  onChange={(e) =>
                    updateStep(idx, {
                      action: {
                        type: "audio_control",
                        command: e.target.value as
                          | "toggle_mic_mute"
                          | "toggle_speaker_mute"
                          | "volume_up"
                          | "volume_down"
                          | "cycle_mixer_target",
                        step: 4,
                        value: null,
                        target: { kind: "mixer_active" },
                      },
                    })
                  }
                  className="w-full rounded border border-white/10 bg-[#141824] px-2 py-1 text-xs text-zinc-100 outline-none"
                >
                  <option value="toggle_mic_mute">Toggle Mic Mute</option>
                  <option value="toggle_speaker_mute">Toggle Speaker / App Mute</option>
                  <option value="volume_up">Volume Up</option>
                  <option value="volume_down">Volume Down</option>
                  <option value="cycle_mixer_target">Cycle Audio Mixer App</option>
                </select>
              )}
              {step.action.type === "shell_command" && (
                <input
                  type="text"
                  value={step.action.command}
                  onChange={(e) =>
                    updateStep(idx, {
                      action: { ...step.action, command: e.target.value } as Action,
                    })
                  }
                  placeholder="echo hello"
                  className="w-full rounded border border-white/10 bg-[#141824] px-2 py-1 font-mono text-xs text-zinc-100 outline-none"
                />
              )}
              {step.action.type === "obs_action" && (() => {
                const obsCmd = step.action.command;
                return (
                  <div className="flex flex-wrap items-center gap-1">
                    <select
                      value={obsCmd.op}
                      onChange={(e) => {
                        const op = e.target.value;
                        const map: Record<string, Action> = {
                          switch_scene: { type: "obs_action", command: { op: "switch_scene", scene_name: "Scene" } },
                          set_preview_scene: { type: "obs_action", command: { op: "set_preview_scene", scene_name: "Scene" } },
                          trigger_transition: { type: "obs_action", command: { op: "trigger_transition" } },
                          toggle_studio_mode: { type: "obs_action", command: { op: "toggle_studio_mode" } },
                          toggle_stream: { type: "obs_action", command: { op: "toggle_stream" } },
                          start_stream: { type: "obs_action", command: { op: "start_stream" } },
                          stop_stream: { type: "obs_action", command: { op: "stop_stream" } },
                          toggle_record: { type: "obs_action", command: { op: "toggle_record" } },
                          start_record: { type: "obs_action", command: { op: "start_record" } },
                          stop_record: { type: "obs_action", command: { op: "stop_record" } },
                          toggle_record_pause: { type: "obs_action", command: { op: "toggle_record_pause" } },
                          save_replay_buffer: { type: "obs_action", command: { op: "save_replay_buffer" } },
                          toggle_replay_buffer: { type: "obs_action", command: { op: "toggle_replay_buffer" } },
                          toggle_virtual_cam: { type: "obs_action", command: { op: "toggle_virtual_cam" } },
                          toggle_input_mute: { type: "obs_action", command: { op: "toggle_input_mute", input_name: "Mic/Aux" } },
                          set_input_mute: { type: "obs_action", command: { op: "set_input_mute", input_name: "Mic/Aux", muted: true } },
                          toggle_scene_item: { type: "obs_action", command: { op: "toggle_scene_item", scene_name: "", item_name: "Webcam" } },
                          set_scene_item_enabled: { type: "obs_action", command: { op: "set_scene_item_enabled", scene_name: "", item_name: "Webcam", enabled: true } },
                          toggle_source_filter: { type: "obs_action", command: { op: "toggle_source_filter", source_name: "Webcam", filter_name: "Blur" } },
                          refresh_browser_source: { type: "obs_action", command: { op: "refresh_browser_source", input_name: "Alerts" } },
                          take_source_screenshot: { type: "obs_action", command: { op: "take_source_screenshot", source_name: "", file_path: null } },
                          trigger_hotkey: { type: "obs_action", command: { op: "trigger_hotkey", hotkey_name: "OBSBasic.Screenshot" } },
                        };
                        if (map[op]) updateStep(idx, { action: map[op] });
                      }}
                      className="min-w-[130px] flex-1 rounded border border-white/10 bg-[#141824] px-2 py-1 text-xs text-zinc-100 outline-none"
                    >
                      <option value="switch_scene">OBS Switch Scene</option>
                      <option value="set_preview_scene">OBS Preview Scene</option>
                      <option value="trigger_transition">OBS Studio Cut</option>
                      <option value="toggle_studio_mode">OBS Studio Mode</option>
                      <option value="toggle_stream">OBS Toggle Stream</option>
                      <option value="start_stream">OBS Start Stream</option>
                      <option value="stop_stream">OBS Stop Stream</option>
                      <option value="toggle_record">OBS Toggle Record</option>
                      <option value="start_record">OBS Start Record</option>
                      <option value="stop_record">OBS Stop Record</option>
                      <option value="toggle_record_pause">OBS Pause Record</option>
                      <option value="save_replay_buffer">OBS Save Replay</option>
                      <option value="toggle_replay_buffer">OBS Toggle Replay</option>
                      <option value="toggle_virtual_cam">OBS Virtual Cam</option>
                      <option value="toggle_input_mute">OBS Toggle Mute</option>
                      <option value="set_input_mute">OBS Set Mute</option>
                      <option value="toggle_scene_item">OBS Toggle Source</option>
                      <option value="set_scene_item_enabled">OBS Show/Hide Source</option>
                      <option value="toggle_source_filter">OBS Toggle Filter</option>
                      <option value="refresh_browser_source">OBS Refresh Browser</option>
                      <option value="take_source_screenshot">OBS Screenshot</option>
                      <option value="trigger_hotkey">OBS Hotkey</option>
                    </select>

                    {(obsCmd.op === "switch_scene" || obsCmd.op === "set_preview_scene") && (
                      <input
                        type="text"
                        value={obsCmd.scene_name}
                        onChange={(e) =>
                          updateStep(idx, {
                            action: { type: "obs_action", command: { ...obsCmd, scene_name: e.target.value } },
                          })
                        }
                        placeholder="Scene"
                        className="w-24 rounded border border-white/10 bg-[#141824] px-1.5 py-1 text-xs text-zinc-100 outline-none"
                      />
                    )}
                    {(obsCmd.op === "toggle_input_mute" || obsCmd.op === "refresh_browser_source") && (
                      <input
                        type="text"
                        value={obsCmd.input_name}
                        onChange={(e) =>
                          updateStep(idx, {
                            action: { type: "obs_action", command: { ...obsCmd, input_name: e.target.value } },
                          })
                        }
                        placeholder="Input"
                        className="w-24 rounded border border-white/10 bg-[#141824] px-1.5 py-1 text-xs text-zinc-100 outline-none"
                      />
                    )}
                    {obsCmd.op === "set_input_mute" && (
                      <>
                        <input
                          type="text"
                          value={obsCmd.input_name}
                          onChange={(e) =>
                            updateStep(idx, {
                              action: { type: "obs_action", command: { ...obsCmd, input_name: e.target.value } },
                            })
                          }
                          placeholder="Input"
                          className="w-20 rounded border border-white/10 bg-[#141824] px-1.5 py-1 text-xs text-zinc-100 outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            updateStep(idx, {
                              action: { type: "obs_action", command: { ...obsCmd, muted: !obsCmd.muted } },
                            })
                          }
                          className={`rounded px-1.5 py-1 text-[10px] font-semibold ${
                            obsCmd.muted ? "bg-rose-500/20 text-rose-200" : "bg-emerald-500/20 text-emerald-200"
                          }`}
                        >
                          {obsCmd.muted ? "Mute" : "Unmute"}
                        </button>
                      </>
                    )}
                    {(obsCmd.op === "toggle_scene_item" || obsCmd.op === "set_scene_item_enabled") && (
                      <>
                        <input
                          type="text"
                          value={obsCmd.item_name}
                          onChange={(e) =>
                            updateStep(idx, {
                              action: { type: "obs_action", command: { ...obsCmd, item_name: e.target.value } },
                            })
                          }
                          placeholder="Source"
                          className="w-24 rounded border border-white/10 bg-[#141824] px-1.5 py-1 text-xs text-zinc-100 outline-none"
                        />
                        {obsCmd.op === "set_scene_item_enabled" && (
                          <button
                            type="button"
                            onClick={() =>
                              updateStep(idx, {
                                action: { type: "obs_action", command: { ...obsCmd, enabled: !obsCmd.enabled } },
                              })
                            }
                            className={`rounded px-1.5 py-1 text-[10px] font-semibold ${
                              obsCmd.enabled ? "bg-emerald-500/20 text-emerald-200" : "bg-rose-500/20 text-rose-200"
                            }`}
                          >
                            {obsCmd.enabled ? "Show" : "Hide"}
                          </button>
                        )}
                      </>
                    )}
                    {obsCmd.op === "toggle_source_filter" && (
                      <input
                        type="text"
                        value={obsCmd.filter_name}
                        onChange={(e) =>
                          updateStep(idx, {
                            action: { type: "obs_action", command: { ...obsCmd, filter_name: e.target.value } },
                          })
                        }
                        placeholder="Filter"
                        className="w-24 rounded border border-white/10 bg-[#141824] px-1.5 py-1 text-xs text-zinc-100 outline-none"
                      />
                    )}
                    {obsCmd.op === "trigger_hotkey" && (
                      <input
                        type="text"
                        value={obsCmd.hotkey_name}
                        onChange={(e) =>
                          updateStep(idx, {
                            action: { type: "obs_action", command: { ...obsCmd, hotkey_name: e.target.value } },
                          })
                        }
                        placeholder="Hotkey"
                        className="w-28 rounded border border-white/10 bg-[#141824] px-1.5 py-1 font-mono text-[11px] text-zinc-100 outline-none"
                      />
                    )}
                  </div>
                );
              })()}
              {step.action.type === "play_sound" && (
                <input
                  type="text"
                  value={step.action.file_path}
                  onChange={(e) =>
                    updateStep(idx, {
                      action: { ...step.action, file_path: e.target.value } as Action,
                    })
                  }
                  placeholder="C:\sounds\beep.wav"
                  className="w-full rounded border border-white/10 bg-[#141824] px-2 py-1 text-xs text-zinc-100 outline-none"
                />
              )}
            </div>

            <label className="flex items-center gap-1 text-[10px] text-zinc-400">
              <span>Delay</span>
              <input
                type="number"
                min={0}
                max={30000}
                step={50}
                value={step.delay_ms}
                onChange={(e) =>
                  updateStep(idx, { delay_ms: Math.max(0, Number(e.target.value) || 0) })
                }
                className="w-16 rounded border border-white/10 bg-[#141824] px-1.5 py-1 text-right font-mono text-xs text-zinc-100 outline-none"
              />
              <span>ms</span>
            </label>

            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => moveStep(idx, -1)}
                disabled={idx === 0}
                className="rounded p-1 text-zinc-400 hover:bg-white/10 disabled:opacity-30"
              >
                <ArrowUp size={12} />
              </button>
              <button
                type="button"
                onClick={() => moveStep(idx, 1)}
                disabled={idx === steps.length - 1}
                className="rounded p-1 text-zinc-400 hover:bg-white/10 disabled:opacity-30"
              >
                <ArrowDown size={12} />
              </button>
              <button
                type="button"
                onClick={() => removeStep(idx)}
                className="rounded p-1 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-400"
              >
                <Trash2 size={12} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

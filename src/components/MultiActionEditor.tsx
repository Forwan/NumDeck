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
              {step.action.type === "obs_action" && (
                <select
                  value={step.action.command.op}
                  onChange={(e) => {
                    const op = e.target.value;
                    if (op === "toggle_record")
                      updateStep(idx, { action: { type: "obs_action", command: { op: "toggle_record" } } });
                    else if (op === "toggle_stream")
                      updateStep(idx, { action: { type: "obs_action", command: { op: "toggle_stream" } } });
                    else
                      updateStep(idx, {
                        action: { type: "obs_action", command: { op: "switch_scene", scene_name: "Scene" } },
                      });
                  }}
                  className="w-full rounded border border-white/10 bg-[#141824] px-2 py-1 text-xs text-zinc-100 outline-none"
                >
                  <option value="toggle_record">OBS Toggle Record</option>
                  <option value="toggle_stream">OBS Toggle Stream</option>
                  <option value="switch_scene">OBS Switch Scene</option>
                </select>
              )}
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

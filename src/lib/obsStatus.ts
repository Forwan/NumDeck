import type { ObsLiveStatus } from "../types/deck";

export function formatDurationCompact(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export const EMPTY_OBS_STATUS: ObsLiveStatus = {
  connected: false,
  streaming: false,
  recording: false,
  recording_paused: false,
  record_seconds: 0,
  stream_seconds: 0,
  replay_buffer_active: false,
  virtual_cam_active: false,
  studio_mode_enabled: false,
  current_scene: null,
  current_preview_scene: null,
  muted_inputs: {},
  scene_items_enabled: {},
  filters_enabled: {},
};

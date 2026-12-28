import { Disc3, Music2, Pause, Play, SkipBack, SkipForward } from "lucide-react";
import type { MediaCommand, NowPlayingInfo } from "../types/deck";

interface NowPlayingBarProps {
  nowPlaying: NowPlayingInfo | null;
  variant: "mobile" | "hud" | "studio" | "console" | "console_inline";
  interactive?: boolean;
  isIdLang?: boolean;
  onMediaCommand: (cmd: MediaCommand) => void;
}

function MiniEqualizer({
  playing,
  animated,
}: {
  playing: boolean;
  animated: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex h-2.5 items-end gap-[2px] align-middle"
    >
      <span
        className={`w-[2px] rounded-full ${
          playing
            ? animated
              ? "nd-eq-bar h-full bg-emerald-400"
              : "h-[48%] bg-emerald-400"
            : "h-[35%] bg-zinc-500/70"
        }`}
      />
      <span
        className={`w-[2px] rounded-full ${
          playing
            ? animated
              ? "nd-eq-bar h-full bg-emerald-400"
              : "h-[92%] bg-emerald-400"
            : "h-[60%] bg-zinc-500/70"
        }`}
      />
      <span
        className={`w-[2px] rounded-full ${
          playing
            ? animated
              ? "nd-eq-bar h-full bg-emerald-400"
              : "h-[64%] bg-emerald-400"
            : "h-[42%] bg-zinc-500/70"
        }`}
      />
    </span>
  );
}

export function NowPlayingBar({
  nowPlaying,
  variant,
  interactive = true,
  isIdLang = false,
  onMediaCommand,
}: NowPlayingBarProps) {
  const isHud = variant === "hud";
  const isMobile = variant === "mobile";
  const isConsole = variant === "console";
  const isConsoleInline = variant === "console_inline";
  // Animate equalizer only on phone browsers (0% PC CPU); Desktop Studio & HUD stay static
  // so WebView2's backdrop-filter compositor stays at ~0.05% idle CPU.
  const isPhoneSurface = isMobile || isConsole || isConsoleInline;

  // Non-console variants auto-hide cleanly when nothing is playing
  if (!nowPlaying && !isConsole && !isConsoleInline) {
    return null;
  }

  const fire = (cmd: MediaCommand, e: React.MouseEvent | React.PointerEvent) => {
    e.stopPropagation();
    if (!interactive) return;
    onMediaCommand(cmd);
  };

  const containerClass = isHud
    ? "rounded-xl px-2 py-1"
    : isMobile
    ? "mx-2.5 mt-2 shrink-0 rounded-2xl px-2.5 py-2 shadow-sm"
    : isConsole
    ? "w-full shrink-0 rounded-2xl px-3 py-2.5 shadow-md"
    : isConsoleInline
    ? "min-w-0 flex-1 max-w-[460px] rounded-xl px-2 py-1"
    : "w-full rounded-xl px-2.5 py-1.5";

  const artSizeClass = isHud
    ? "h-7 w-7 rounded-lg"
    : isConsole
    ? "h-11 w-11 rounded-xl"
    : isConsoleInline
    ? "h-8 w-8 rounded-lg"
    : isMobile
    ? "h-10 w-10 rounded-xl"
    : "h-8 w-8 rounded-lg";

  const btnSizeClass = isHud
    ? "h-6 w-6"
    : isConsole
    ? "h-9 w-9"
    : isConsoleInline
    ? "h-7 w-7"
    : isMobile
    ? "h-8 w-8"
    : "h-7 w-7";

  const playBtnSizeClass = isHud
    ? "h-6 w-6"
    : isConsole
    ? "h-9 w-11"
    : isConsoleInline
    ? "h-7 w-8"
    : isMobile
    ? "h-8 w-9"
    : "h-7 w-8";

  const iconPx = isHud ? 12 : isConsole ? 15 : isConsoleInline ? 13 : 14;
  const isPlaying = Boolean(nowPlaying?.playing);

  return (
    <div
      className={[
        "relative flex items-center justify-between gap-2 overflow-hidden border bg-[#121622] transition-all",
        isPlaying ? "border-emerald-400/25" : "border-white/10",
        containerClass,
      ].join(" ")}
    >
      {/* Subtle Ambient Blurred Album Art Glow (lightweight blur-md to avoid heavy GPU re-blur) */}
      {nowPlaying?.artwork_data_url && (
        <img
          src={nowPlaying.artwork_data_url}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-[0.14] blur-md saturate-150"
          draggable={false}
        />
      )}

      {/* Album Art + Track Info */}
      <div className="relative z-10 flex min-w-0 flex-1 items-center gap-2.5">
        <div
          className={[
            "relative flex shrink-0 items-center justify-center overflow-hidden border bg-[#0b0d14] shadow-sm",
            isPlaying ? "border-emerald-400/40" : "border-white/10",
            artSizeClass,
          ].join(" ")}
        >
          {nowPlaying?.artwork_data_url ? (
            <img
              src={nowPlaying.artwork_data_url}
              alt=""
              className="h-full w-full object-cover"
              draggable={false}
            />
          ) : nowPlaying ? (
            <Music2 size={isHud ? 13 : isConsole ? 18 : 15} className="text-sky-400" />
          ) : (
            <Disc3 size={isConsole ? 18 : 15} className="text-zinc-500" />
          )}
          {isPlaying && (
            <span className="absolute bottom-0.5 right-0.5 h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399] ring-1 ring-black/60" />
          )}
        </div>

        <div className="min-w-0 flex-1 leading-tight">
          {nowPlaying ? (
            <>
              <div
                className={`truncate font-bold text-zinc-100 ${
                  isHud
                    ? "text-[10px]"
                    : isConsole
                    ? "text-[13px]"
                    : isConsoleInline
                    ? "text-[11px]"
                    : "text-xs"
                }`}
                title={nowPlaying.title}
              >
                {nowPlaying.title}
              </div>
              <div className="mt-0.5 flex items-center gap-1.5 truncate text-[10px] text-zinc-400">
                <MiniEqualizer playing={isPlaying} animated={isPhoneSurface} />
                <span className="truncate">
                  {nowPlaying.artist || nowPlaying.album || nowPlaying.source_app}
                </span>
                {nowPlaying.artist && (
                  <>
                    <span className="opacity-45">·</span>
                    <span className="shrink-0 rounded bg-sky-500/15 px-1.5 py-[1px] font-mono text-[9px] font-semibold text-sky-300">
                      {nowPlaying.source_app}
                    </span>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <div
                className={`truncate font-semibold text-zinc-300 ${
                  isConsole ? "text-xs" : "text-[11px]"
                }`}
              >
                {isIdLang ? "Media Siap Diputar" : "Media Ready"}
              </div>
              <div className="truncate text-[10px] text-zinc-500">
                {isIdLang
                  ? "Putar Spotify / YouTube atau ketuk Play"
                  : "Play Spotify / YouTube or tap Play"}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Interactive Transport Controls (Prev / Play-Pause / Next) */}
      {interactive && (
        <div className="relative z-10 flex shrink-0 items-center gap-1">
          <button
            type="button"
            onMouseDown={isHud ? (e) => fire("previous", e) : undefined}
            onClick={!isHud ? (e) => fire("previous", e) : undefined}
            title="Previous Track"
            className={`flex items-center justify-center rounded-xl border border-transparent text-zinc-300 transition-all hover:border-white/10 hover:bg-white/10 hover:text-white active:scale-90 ${btnSizeClass}`}
          >
            <SkipBack size={iconPx} />
          </button>

          <button
            type="button"
            onMouseDown={isHud ? (e) => fire("play_pause", e) : undefined}
            onClick={!isHud ? (e) => fire("play_pause", e) : undefined}
            title={isPlaying ? "Pause" : "Play"}
            className={`flex items-center justify-center rounded-xl border transition-all active:scale-90 ${
              isPlaying
                ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.22)] hover:bg-emerald-500/30"
                : "border-sky-500/45 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
            } ${playBtnSizeClass}`}
          >
            {isPlaying ? (
              <Pause size={iconPx} />
            ) : (
              <Play size={iconPx} className="translate-x-[0.5px]" />
            )}
          </button>

          <button
            type="button"
            onMouseDown={isHud ? (e) => fire("next", e) : undefined}
            onClick={!isHud ? (e) => fire("next", e) : undefined}
            title="Next Track"
            className={`flex items-center justify-center rounded-xl border border-transparent text-zinc-300 transition-all hover:border-white/10 hover:bg-white/10 hover:text-white active:scale-90 ${btnSizeClass}`}
          >
            <SkipForward size={iconPx} />
          </button>
        </div>
      )}
    </div>
  );
}

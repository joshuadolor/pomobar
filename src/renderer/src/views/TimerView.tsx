import { useEffect, useMemo, useState } from "react";
import type {
  Settings,
  StatsSummary,
  TimerSnapshot,
  YouTubeLink,
} from "@domain/index";
import {
  YOUTUBE_URL_EXAMPLE,
  describeLink,
  getRemainingMs,
  progress,
  toDurations,
} from "@domain/index";
import type { PlayerStatus, PomobarApi, Route } from "@shared/ipc";
import {
  cycleSegments,
  headlineFor,
  formatClock,
  formatAccelerator,
  needsPlayerAttention,
  phaseTitle,
  primaryLabel,
  sessionsLabel,
  streakLabel,
  thumbnailMode,
  validateLinkInput,
} from "../lib/view";
import { fetchVideoTitle, cachedVideoMeta } from "../lib/youtube-meta";
import type { VideoMeta } from "../lib/youtube-meta";
import {
  GearIcon,
  MusicNoteIcon,
  ResetIcon,
  SkipIcon,
} from "../components/icons";
import { Ring } from "../components/Ring";
import { Toggle } from "../components/controls";
import { VideoPanel } from "../components/VideoPanel";

const RING_SIZE = 248;

function useAlignedNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    let timeout: number | undefined;

    const schedule = (): void => {
      const delay = 1000 - (Date.now() % 1000) + 20;
      timeout = window.setTimeout(() => {
        setNow(Date.now());
        schedule();
      }, delay);
    };

    setNow(Date.now());
    schedule();
    return () => {
      if (timeout !== undefined) window.clearTimeout(timeout);
    };
  }, [active]);

  return now;
}

interface TimerViewProps {
  api: PomobarApi;
  snapshot: TimerSnapshot;
  settings: Settings;
  stats: StatsSummary;
  miniVisible: boolean;
  version: string;
  link: YouTubeLink | null;
  playerStatus: PlayerStatus;
  onToggle: () => void;
  onSkip: () => void;
  onReset: () => void;
  onNavigate: (route: Route) => void;
}

export function TimerView({
  api,
  snapshot,
  settings,
  stats,
  miniVisible,
  version,
  link,
  playerStatus,
  onToggle,
  onSkip,
  onReset,
  onNavigate,
}: TimerViewProps) {
  const durations = useMemo(() => toDurations(settings), [settings]);
  const now = useAlignedNow(snapshot.mode === "running");
  const remaining = getRemainingMs(snapshot, now);
  const ratio = progress(snapshot, now, durations);
  const time = formatClock(remaining);

  const [resetArmed, setResetArmed] = useState(false);
  const [videoVisible, setVideoVisible] = useState(true);
  const [statusAge, setStatusAge] = useState(0);

  // A collapsed panel hides the consent wall / sign-in form, so track how long
  // the player has been loading and surface the escape hatch once it stalls.
  useEffect(() => {
    if (playerStatus !== "loading") {
      setStatusAge(0);
      return;
    }
    const startedAt = Date.now();
    setStatusAge(0);
    const interval = window.setInterval(() => {
      setStatusAge(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [playerStatus, link?.videoId]);

  useEffect(() => {
    if (!resetArmed) return;
    const timeout = window.setTimeout(() => setResetArmed(false), 3000);
    return () => window.clearTimeout(timeout);
  }, [resetArmed]);

  const armReset = (): void => {
    if (resetArmed) {
      setResetArmed(false);
      onReset();
      return;
    }
    setResetArmed(true);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName.toLowerCase();
      const typing =
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target?.isContentEditable === true;

      if (event.key === "Escape") {
        event.preventDefault();
        api.window.hide();
        return;
      }
      if (typing) return;

      if (event.code === "Space" || event.key === " ") {
        if (target?.closest("button") !== null && target?.closest("button") !== undefined) {
          return;
        }
        event.preventDefault();
        onToggle();
      } else if (event.key === "s" || event.key === "S") {
        event.preventDefault();
        onSkip();
      } else if (event.key === "r" || event.key === "R") {
        event.preventDefault();
        armReset();
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [api, onToggle, onSkip, resetArmed]);

  const paused = snapshot.mode === "paused";
  const cycleTotal = Math.max(1, Math.round(settings.longBreakEvery));
  const segments = cycleSegments(
    snapshot.phase,
    snapshot.mode,
    snapshot.focusInCycle,
    settings.longBreakEvery,
  );
  const playerNeedsAttention =
    link !== null &&
    (playerStatus === "error" ||
      (snapshot.mode === "running" &&
        needsPlayerAttention(playerStatus, statusAge)));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="drag flex h-12 shrink-0 items-center justify-between pr-5 pl-[72px]">
        <span
          className={`no-drag rounded-full border px-2.5 py-[3px] text-[10px] font-medium tracking-[0.12em] uppercase ${
            snapshot.phase === "focus"
              ? "border-transparent bg-accent-soft text-ink"
              : "border-line bg-elevated text-muted"
          }`}
        >
          {phaseTitle(snapshot.phase)}
        </span>
        <span className="wordmark">Pomobar</span>
      </header>

      <main className="scroll-area flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 pt-1 pb-4">
        <section className="flex flex-col items-center">
          <Ring progress={ratio} size={RING_SIZE}>
            {paused ? (
              <span className="mb-1.5 text-[10px] font-medium tracking-[0.16em] text-muted uppercase">
                Paused
              </span>
            ) : null}
            <span
              role="timer"
              aria-live="off"
              aria-label={`${phaseTitle(snapshot.phase)} remaining`}
              className={`timer-time ${
                paused
                  ? "text-muted"
                  : snapshot.mode === "running"
                    ? "text-ink"
                    : "text-ink"
              }`}
            >
              {time}
            </span>
            <span
              aria-live="polite"
              className="mt-2 text-[11.5px] leading-[1.4] text-muted"
            >
              {headlineFor(
                snapshot.phase,
                snapshot.focusInCycle,
                durations.longBreakEvery,
              )}
            </span>
          </Ring>
        </section>

        <section aria-label="Timer controls">
          <div className="grid grid-cols-[46px_46px_1fr] gap-2">
            <button
              type="button"
              onClick={onSkip}
              title="Skip phase (S)"
              aria-label="Skip phase"
              className="flex h-[46px] items-center justify-center rounded-[12px] border border-line bg-elevated text-muted transition-colors duration-200 hover:border-line-strong hover:text-ink"
            >
              <SkipIcon />
            </button>
            <button
              type="button"
              onClick={armReset}
              title="Reset timer (R)"
              aria-label={resetArmed ? "Confirm reset" : "Reset timer"}
              className={`flex h-[46px] items-center justify-center rounded-[12px] border bg-elevated transition-colors duration-200 ${
                resetArmed
                  ? "border-danger text-danger"
                  : "border-line text-muted hover:border-line-strong hover:text-ink"
              }`}
            >
              <ResetIcon />
            </button>
            <button
              type="button"
              onClick={onToggle}
              className="h-[46px] rounded-[12px] bg-accent text-[14px] font-semibold text-on-accent transition-colors duration-200 hover:bg-accent-strong"
            >
              {primaryLabel(snapshot.mode, snapshot.phase)}
            </button>
          </div>
          <p
            aria-live="polite"
            className="mt-2 h-4 text-center text-[10.5px] leading-[1.4] text-muted"
          >
            {resetArmed
              ? "Click reset again to confirm"
              : `Space start/pause · S skip · Esc hide · ${formatAccelerator(api.platform)} panel`}
          </p>
        </section>

        <div
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={cycleTotal}
          aria-valuenow={Math.max(0, Math.floor(snapshot.focusInCycle))}
          aria-label="Focus sessions in this cycle"
          className="flex gap-[6px]"
        >
          {segments.map((state, index) => (
            <span
              key={index}
              className={`h-[3px] flex-1 rounded-full ${
                state === "upcoming" ? "bg-line" : "bg-accent"
              }`}
              style={state === "current" ? { opacity: 0.45 } : undefined}
            />
          ))}
        </div>

        <VideoPanel api={api} visible={link !== null && videoVisible} />

        {playerNeedsAttention ? (
          <div
            role="status"
            className="-mt-1 flex flex-col gap-2 rounded-[12px] border border-line bg-elevated px-3 py-2.5"
          >
            <p className="text-[11px] leading-[1.45] text-muted">
              YouTube is waiting for a click. Open the video panel, accept
              cookies or sign in, then press play.
            </p>
            <div className="flex items-center gap-4">
              {!videoVisible ? (
                <button
                  type="button"
                  onClick={() => setVideoVisible(true)}
                  className="text-[11px] font-medium text-ink underline-offset-2 transition-colors duration-200 hover:underline"
                >
                  Show video
                </button>
              ) : null}
              {playerStatus === "error" ? (
                <button
                  type="button"
                  onClick={() => {
                    if (link !== null) api.window.openExternal(link.url);
                  }}
                  className="text-[11px] text-muted underline-offset-2 transition-colors duration-200 hover:text-ink hover:underline"
                >
                  Open in YouTube
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        <MusicCard
          api={api}
          settings={settings}
          link={link}
          playerStatus={playerStatus}
          videoVisible={videoVisible}
          onToggleVideo={() => setVideoVisible((value) => !value)}
        />

        <div className="flex items-center justify-between gap-3 text-[12px] text-muted">
          <span className="truncate">
            Today {sessionsLabel(stats.todaySessions, stats.todayMinutes)} ·{" "}
            {streakLabel(stats.streakDays)}
          </span>
          <button
            type="button"
            onClick={() => onNavigate("stats")}
            className="shrink-0 text-[12px] text-muted underline-offset-2 transition-colors duration-200 hover:text-ink hover:underline"
          >
            Statistics
          </button>
        </div>
      </main>

      <footer className="mt-auto flex shrink-0 items-center justify-between gap-2 px-5 pb-3">
        <div className="flex items-center gap-2">
          <span className="text-[12px] text-muted">Mini timer</span>
          <Toggle
            checked={miniVisible}
            label="Mini timer"
            onChange={() => {
              void api.window.toggleMini();
            }}
          />
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("settings")}
            aria-label="Settings"
            title="Settings"
            className="flex h-7 w-7 items-center justify-center rounded-[8px] text-muted transition-colors duration-200 hover:bg-elevated hover:text-ink"
          >
            <GearIcon />
          </button>
          <span className="text-[10px] text-faint">v{version}</span>
        </div>
      </footer>
    </div>
  );
}

interface MusicCardProps {
  api: PomobarApi;
  settings: Settings;
  link: YouTubeLink | null;
  playerStatus: PlayerStatus;
  videoVisible: boolean;
  onToggleVideo: () => void;
}

function MusicCard({
  api,
  settings,
  link,
  playerStatus,
  videoVisible,
  onToggleVideo,
}: MusicCardProps) {
  const rawSaved = settings.youtubeUrl.trim();
  const invalidSaved = rawSaved !== "" && link === null;

  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState(invalidSaved ? rawSaved : "");
  const [error, setError] = useState<string | null>(
    invalidSaved ? "That doesn't look like a YouTube link." : null,
  );
  const [thumbFailed, setThumbFailed] = useState(false);
  const [thumbLoaded, setThumbLoaded] = useState(false);
  const [meta, setMeta] = useState<VideoMeta | null>(null);

  useEffect(() => {
    setThumbFailed(false);
    setThumbLoaded(false);
  }, [link?.videoId]);

  // Show describeLink() immediately, then swap in the real title when the
  // main-process metadata lookup resolves; the card never waits on it.
  useEffect(() => {
    setMeta(null);
    if (link === null) return;
    const cached = cachedVideoMeta(link.videoId);
    if (cached !== null) {
      setMeta(cached);
      return;
    }
    const controller = new AbortController();
    void fetchVideoTitle(link, controller.signal).then((result) => {
      if (controller.signal.aborted || result === null) return;
      setMeta(result);
    });
    return () => controller.abort();
  }, [link?.videoId]);

  const showSaved = link !== null && !editing;
  const thumb = thumbnailMode(link, thumbFailed);

  const statusText =
    link === null
      ? "No link"
      : playerStatus === "playing"
        ? "Playing"
        : playerStatus === "loading"
          ? "Loading"
          : playerStatus === "error"
            ? "Error"
            : playerStatus === "paused"
              ? "Paused"
              : "Ready";

  const save = (): void => {
    const result = validateLinkInput(input);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setError(null);
    void api.settings
      .update({ youtubeUrl: result.link.url })
      .then(() => {
        setEditing(false);
        setInput("");
      })
      .catch((error: unknown) => {
        console.error("[pomobar] saving link failed", error);
      });
  };

  const remove = (): void => {
    setEditing(false);
    setInput("");
    setError(null);
    void api.settings.update({ youtubeUrl: "" }).catch((error: unknown) => {
      console.error("[pomobar] removing link failed", error);
    });
  };

  const startEditing = (): void => {
    setEditing(true);
    setInput(rawSaved);
    setError(null);
  };

  return (
    <section className="mt-4 rounded-[14px] border border-line bg-elevated p-3">
      <div className="flex items-center justify-between">
        <h2 className="text-[12px] font-medium text-ink">Focus music</h2>
        <div className="flex items-center gap-3">
          {link !== null ? (
            <button
              type="button"
              onClick={onToggleVideo}
              className="text-[11px] text-muted underline-offset-2 transition-colors duration-200 hover:text-ink hover:underline"
            >
              {videoVisible ? "Hide video" : "Video"}
            </button>
          ) : null}
          <span className="text-[11px] text-muted">{statusText}</span>
        </div>
      </div>

      {showSaved ? (
        <>
          <div className="mt-2.5 flex items-center gap-3">
            <div className="relative flex h-10 w-[72px] shrink-0 items-center justify-center overflow-hidden rounded-[8px] border border-line bg-input">
              <MusicNoteIcon size={16} className="text-faint" />
              {thumb === "image" ? (
                <img
                  src={`https://i.ytimg.com/vi/${link.videoId}/mqdefault.jpg`}
                  alt=""
                  width={72}
                  height={40}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover transition-opacity duration-200"
                  style={{ opacity: thumbLoaded ? 1 : 0 }}
                  onLoad={() => setThumbLoaded(true)}
                  onError={() => setThumbFailed(true)}
                />
              ) : null}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] leading-[1.35] text-ink">
                {meta?.title ?? describeLink(link)}
              </p>
              {meta !== null && meta.channel !== "" ? (
                <p className="mt-0.5 truncate text-[11px] leading-[1.3] text-muted">
                  {meta.channel}
                </p>
              ) : null}
            </div>
          </div>
          <div className="mt-2 flex items-center gap-4">
            <button
              type="button"
              onClick={startEditing}
              className="text-[11px] text-muted underline-offset-2 transition-colors duration-200 hover:text-ink hover:underline"
            >
              Change
            </button>
            <button
              type="button"
              onClick={remove}
              className="text-[11px] text-muted underline-offset-2 transition-colors duration-200 hover:text-ink hover:underline"
            >
              Remove
            </button>
            <button
              type="button"
              onClick={() => api.window.openExternal(link.url)}
              className="text-[11px] text-muted underline-offset-2 transition-colors duration-200 hover:text-ink hover:underline"
            >
              Open in YouTube
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-[11px] text-muted">
            Paste a YouTube link to play it during focus.
          </p>
          <div className="mt-2 flex items-center gap-2">
            <input
              type="text"
              value={input}
              aria-label="YouTube link"
              aria-invalid={error !== null}
              placeholder="https://youtube.com/watch?v=…"
              onChange={(event) => {
                setInput(event.target.value);
                if (error !== null) setError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") save();
              }}
              className={`h-8 min-w-0 flex-1 rounded-[10px] border bg-input px-2.5 text-[12px] text-ink placeholder:text-faint ${
                error !== null ? "border-danger" : "border-line"
              }`}
            />
            <button
              type="button"
              onClick={save}
              className="h-8 shrink-0 rounded-[10px] border border-line-strong bg-elevated px-3 text-[11px] font-medium text-ink transition-colors duration-200 hover:bg-input"
            >
              Save
            </button>
          </div>
          {error !== null ? (
            <p role="alert" className="mt-1.5 text-[11px] text-danger">
              {error}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setInput(YOUTUBE_URL_EXAMPLE);
              setError(null);
            }}
            className="mt-1.5 text-[11px] text-muted underline-offset-2 transition-colors duration-200 hover:text-ink hover:underline"
          >
            Use a lo-fi stream
          </button>
        </>
      )}
    </section>
  );
}

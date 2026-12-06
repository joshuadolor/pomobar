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
import type { PlayerErrorInfo } from "../lib/player";
import {
  headlineFor,
  formatClock,
  phaseTitle,
  primaryLabel,
  sessionsLabel,
  streakLabel,
  validateLinkInput,
} from "../lib/view";
import { GearIcon, ResetIcon, SkipIcon } from "../components/icons";
import { Ring } from "../components/Ring";
import { Toggle } from "../components/controls";

const RING_SIZE = 224;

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
  playerError: PlayerErrorInfo | null;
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
  playerError,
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

      <main className="flex min-h-0 flex-1 flex-col px-5 pb-3">
        <section className="flex flex-col items-center pt-1">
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
              className="mt-2 text-[12px] text-muted"
            >
              {headlineFor(
                snapshot.phase,
                snapshot.focusInCycle,
                durations.longBreakEvery,
              )}
            </span>
          </Ring>
        </section>

        <section
          aria-label="Timer controls"
          className="mt-4 grid grid-cols-[46px_46px_1fr] gap-2"
        >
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
        </section>

        <p
          aria-live="polite"
          className="mt-2 h-3 text-center text-[10px] text-faint"
        >
          {resetArmed
            ? "Click reset again to confirm"
            : "Space start/pause · S skip · Esc hide"}
        </p>

        <MusicCard
          api={api}
          settings={settings}
          link={link}
          playerStatus={playerStatus}
          playerError={playerError}
        />

        <div className="mt-auto flex items-center justify-between gap-3 pt-4 text-[12px] text-muted">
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

        <footer className="mt-3 flex items-center justify-between gap-2">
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
          <div className="flex items-center gap-2.5">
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
      </main>
    </div>
  );
}

interface MusicCardProps {
  api: PomobarApi;
  settings: Settings;
  link: YouTubeLink | null;
  playerStatus: PlayerStatus;
  playerError: PlayerErrorInfo | null;
}

function MusicCard({
  api,
  settings,
  link,
  playerStatus,
  playerError,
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

  useEffect(() => {
    setThumbFailed(false);
    setThumbLoaded(false);
  }, [link?.videoId]);

  const showSaved = link !== null && !editing;

  const statusText =
    playerError !== null
      ? "Player error"
      : link === null
        ? "No link"
        : playerStatus === "playing"
          ? "Playing"
          : playerStatus === "loading"
            ? "Loading"
            : playerStatus === "idle"
              ? "Ready"
              : "Paused";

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
        <span className="text-[11px] text-muted">{statusText}</span>
      </div>

      {showSaved ? (
        <>
          <div className="mt-2.5 flex items-center gap-3">
            <div className="relative flex h-9 w-16 shrink-0 items-center justify-center overflow-hidden rounded-[7px] border border-line bg-input">
              <span className="text-[9px] font-semibold tracking-[0.08em] text-faint">
                YT
              </span>
              {thumbFailed ? null : (
                <img
                  src={`https://i.ytimg.com/vi/${link.videoId}/mqdefault.jpg`}
                  alt=""
                  width={64}
                  height={36}
                  className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-200 ${
                    thumbLoaded ? "opacity-100" : "opacity-0"
                  }`}
                  onLoad={() => setThumbLoaded(true)}
                  onError={() => setThumbFailed(true)}
                />
              )}
            </div>
            <p className="min-w-0 flex-1 truncate text-[11px] text-muted">
              {describeLink(link)}
            </p>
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
          </div>
          {playerError !== null ? (
            <p className="mt-2 text-[11px] text-danger">
              YouTube couldn&apos;t play this video. Open it in your browser
              instead.{" "}
              <button
                type="button"
                onClick={() => api.window.openExternal(link.url)}
                className="underline underline-offset-2 transition-colors duration-200 hover:text-ink"
              >
                Open video
              </button>
            </p>
          ) : null}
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

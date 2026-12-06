import {
  formatRemaining,
  localDateKey,
  parseYouTubeInput,
} from "@domain/index";
import type {
  Mode,
  Phase,
  StatsSummary,
  YouTubeLink,
} from "@domain/index";

export const INVALID_LINK_MESSAGE = "That doesn't look like a YouTube link.";

const PHASE_LABELS: Record<Phase, string> = {
  focus: "Focus",
  shortBreak: "Short break",
  longBreak: "Long break",
};

export function phaseTitle(phase: Phase): string {
  return PHASE_LABELS[phase];
}

/**
 * Small caption shown under the ring numerals, e.g.
 * "Session 2 of 4", "Short break" or "Long break".
 */
export function headlineFor(
  phase: Phase,
  focusInCycle: number,
  longBreakEvery: number,
): string {
  if (phase !== "focus") return PHASE_LABELS[phase];

  const total = Math.max(1, Math.round(longBreakEvery));
  const index = Math.min(Math.max(0, Math.floor(focusInCycle)), total - 1);
  return `Session ${index + 1} of ${total}`;
}

export type CycleSegmentState = "complete" | "current" | "upcoming";

/**
 * Segment states for the focus-cycle strip. Completed focus sessions are
 * "complete", the session currently in progress is "current", everything else
 * is "upcoming". A break is itself "current" right after the completed focus
 * sessions. The visual strip is capped at 8 segments.
 */
export function cycleSegments(
  phase: Phase,
  mode: Mode,
  focusInCycle: number,
  longBreakEvery: number,
): CycleSegmentState[] {
  const count = Math.min(8, Math.max(1, Math.round(longBreakEvery)));
  const completed = Math.min(count, Math.max(0, Math.floor(focusInCycle)));
  const inFocus = phase === "focus";
  const active = inFocus ? mode !== "idle" : completed < count;

  return Array.from({ length: count }, (_, index) => {
    if (index < completed) return "complete";
    if (index === completed && active) return "current";
    return "upcoming";
  });
}

/** Minimal shape of `window.location` used by the player helpers. */
export interface LocationLike {
  protocol: string;
  origin: string;
}

/**
 * The origin to hand to the YouTube IFrame API, or null when it must be
 * omitted. A packaged Electron renderer is served from `file://`, where
 * `window.location.origin` is the string "null"; passing that to the API
 * breaks its postMessage handshake, so the key is left out entirely.
 */
export function youtubeOrigin(location: LocationLike): string | null {
  if (location.protocol !== "http:" && location.protocol !== "https:") {
    return null;
  }
  if (location.origin === "null" || location.origin.trim() === "") return null;
  return location.origin;
}

export type PlayerMode = "api" | "direct" | "idle";

export type AppStatus = "loading" | "ready" | "error";

/**
 * Whether this window should own a YouTube player at all. The mini window
 * shares the bundle but has no player container and receives no player
 * commands, so it must never initialize the IFrame API; only the main window
 * may, and only once app state has loaded.
 */
export function shouldActivatePlayer(isMini: boolean, status: AppStatus): boolean {
  return !isMini && status === "ready";
}

/** How long the IFrame API gets to fire onReady before the direct embed. */
export const PLAYER_READY_TIMEOUT_MS = 5000;

/**
 * Whether the direct-embed fallback should take over: the API path is still
 * active, the player never became ready, and the readiness window elapsed.
 */
export function shouldFallBack(
  mode: PlayerMode,
  elapsedMs: number,
  ready: boolean,
): boolean {
  return mode === "api" && !ready && elapsedMs >= PLAYER_READY_TIMEOUT_MS;
}

export interface EmbedOptions {
  autoplay: boolean;
  direct: boolean;
  startSeconds?: number;
  origin?: string | null;
}

/**
 * Builds the YouTube embed URL used by both player paths. Params are emitted
 * in a stable order (videoId in the path, then query keys alphabetically) so
 * the result can be asserted in tests.
 */
export function buildEmbedSrc(
  link: YouTubeLink,
  options: EmbedOptions,
): string {
  const params: string[] = [
    "controls=0",
    "disablekb=1",
    "loop=1",
    "modestbranding=1",
    `playlist=${encodeURIComponent(link.videoId)}`,
    "playsinline=1",
    "rel=0",
  ];

  const startSeconds = options.startSeconds ?? link.startSeconds;
  if (startSeconds > 0) {
    params.push(`start=${Math.round(startSeconds)}`);
  }

  if (options.direct) {
    // Literal forms keep the direct-embed path greppable in the built bundle.
    params.push(options.autoplay ? "autoplay=1" : "autoplay=0");
  } else {
    params.push("enablejsapi=1");
    if (options.origin !== undefined && options.origin !== null) {
      params.push(`origin=${encodeURIComponent(options.origin)}`);
    }
  }

  // Every key is unique, so a plain string sort is the alphabetical key order.
  params.sort();

  return `https://www.youtube.com/embed/${link.videoId}?${params.join("&")}`;
}

export type ThumbnailMode = "image" | "fallback" | "none";

/** Whether the music card should render the thumbnail image or its fallback. */
export function thumbnailMode(
  link: YouTubeLink | null,
  failed: boolean,
): ThumbnailMode {
  if (link === null) return "none";
  return failed ? "fallback" : "image";
}

/** Label for the single primary action. */
export function primaryLabel(mode: Mode, phase: Phase): string {
  if (mode === "running") return "Pause";
  if (mode === "paused") return "Resume";
  return phase === "focus" ? "Start focus" : "Start break";
}

/** Human-readable form of the global show/hide shortcut for a platform. */
export function formatAccelerator(platform: string): string {
  return platform === "darwin" ? "⌥⌘P" : "Alt+Ctrl+P";
}

export function sessionsLabel(count: number, minutes: number): string {
  const safeCount = Math.max(0, Math.round(count));
  const safeMinutes = Math.max(0, Math.round(minutes));
  const sessionWord = safeCount === 1 ? "session" : "sessions";
  return `${safeCount} ${sessionWord} · ${safeMinutes} min`;
}

export function streakLabel(days: number): string {
  const safeDays = Math.max(0, Math.round(days));
  return safeDays === 0 ? "no streak yet" : `${safeDays}-day streak`;
}

export type LinkValidation =
  | { ok: true; link: YouTubeLink }
  | { ok: false; message: string };

export function validateLinkInput(input: string): LinkValidation {
  const link = parseYouTubeInput(input);
  if (link === null) {
    return { ok: false, message: INVALID_LINK_MESSAGE };
  }
  return { ok: true, link };
}

export type NumericSettingField =
  | "focusMinutes"
  | "shortBreakMinutes"
  | "longBreakMinutes"
  | "longBreakEvery";

export const SETTING_BOUNDS: Record<
  NumericSettingField,
  { min: number; max: number }
> = {
  focusMinutes: { min: 1, max: 180 },
  shortBreakMinutes: { min: 1, max: 60 },
  longBreakMinutes: { min: 1, max: 120 },
  longBreakEvery: { min: 1, max: 12 },
};

/** Clamps a numeric setting into its domain bounds. NaN is rejected. */
export function clampSetting(
  field: NumericSettingField,
  value: number,
): number | null {
  if (!Number.isFinite(value)) return null;
  const bounds = SETTING_BOUNDS[field];
  return Math.min(bounds.max, Math.max(bounds.min, Math.round(value)));
}

export interface WeekBar {
  date: string;
  label: string;
  weekday: string;
  minutes: number;
  sessions: number;
  /** 0..100, relative to the busiest day in the window. */
  percent: number;
}

const weekdayShort = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const weekdayLong = new Intl.DateTimeFormat(undefined, { weekday: "long" });

/** Seven chart bars for the last seven days of a StatsSummary. */
export function weekBars(summary: StatsSummary): WeekBar[] {
  const days = summary.last7Days;
  const maxMinutes = days.reduce(
    (max, day) => Math.max(max, day.focusMinutes),
    0,
  );

  return days.map((day) => {
    const date = new Date(`${day.date}T12:00:00`);
    const percent =
      maxMinutes > 0
        ? Math.min(100, Math.max(0, Math.round((day.focusMinutes / maxMinutes) * 100)))
        : 0;
    return {
      date: day.date,
      label: weekdayShort.format(date),
      weekday: weekdayLong.format(date),
      minutes: day.focusMinutes,
      sessions: day.sessions,
      percent,
    };
  });
}

/** Formats a remaining-duration as mm:ss / h:mm:ss through the domain helper. */
export function formatClock(ms: number): string {
  return formatRemaining(ms);
}

const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dateFormat = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
});

export function clockTime(epochMs: number): string {
  return timeFormat.format(new Date(epochMs));
}

export function sessionRange(startedAt: number, endedAt: number): string {
  return `${clockTime(startedAt)}–${clockTime(endedAt)}`;
}

export function shortDate(epochMs: number): string {
  return dateFormat.format(new Date(epochMs));
}

export function dateKeyForOffset(offset: number, now: number): string {
  const d = new Date(now);
  return localDateKey(
    new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset).getTime(),
  );
}

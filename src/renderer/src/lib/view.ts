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
import type { PlayerStatus } from "@shared/ipc";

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

/** Whether the music card should render the thumbnail image or its fallback. */
export type ThumbnailMode = "image" | "fallback" | "none";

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

/** How long a loading player may stay silent before the UI offers a way in. */
export const PLAYER_ATTENTION_SECONDS = 12;

/**
 * Whether the panel should tell the user the video will not start by itself.
 * An error always needs attention (the link may be private or blocked); a
 * loading status only after the 12 s grace period, so a normal start stays
 * quiet. Any other status (playing, paused, idle) never shows the hint.
 */
export function needsPlayerAttention(
  status: PlayerStatus,
  secondsSinceLoading: number,
): boolean {
  if (status === "error") return true;
  if (status !== "loading") return false;
  return secondsSinceLoading >= PLAYER_ATTENTION_SECONDS;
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

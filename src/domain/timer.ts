import type {
  AdvanceOptions,
  CompletedSession,
  Durations,
  Phase,
  TickResult,
  TimerSnapshot,
} from "./types";

export const DEFAULT_DURATIONS: Durations = {
  focusMs: 25 * 60_000,
  shortBreakMs: 5 * 60_000,
  longBreakMs: 15 * 60_000,
  longBreakEvery: 4,
};

export function durationFor(phase: Phase, d: Durations): number {
  switch (phase) {
    case "focus":
      return d.focusMs;
    case "shortBreak":
      return d.shortBreakMs;
    case "longBreak":
      return d.longBreakMs;
  }
}

export function createInitialState(d: Durations = DEFAULT_DURATIONS): TimerSnapshot {
  return {
    phase: "focus",
    mode: "idle",
    endsAt: null,
    remainingMs: d.focusMs,
    completedFocus: 0,
    focusInCycle: 0,
    startedAt: null,
    lastTickAt: null,
  };
}

export function getRemainingMs(state: TimerSnapshot, now: number): number {
  if (state.mode === "running" && state.endsAt !== null) {
    return Math.max(0, state.endsAt - now);
  }
  return state.remainingMs;
}

export function start(
  state: TimerSnapshot,
  now: number,
  d: Durations,
  opts?: AdvanceOptions,
): TimerSnapshot {
  void d;
  void opts;
  if (state.mode === "running") return state;

  const remainingMs = Math.max(0, state.remainingMs);
  return {
    ...state,
    mode: "running",
    endsAt: now + remainingMs,
    remainingMs,
    startedAt: state.phase === "focus" ? (state.startedAt ?? now) : now,
  };
}

export function pause(state: TimerSnapshot, now: number): TimerSnapshot {
  if (state.mode !== "running" || state.endsAt === null) return state;

  return {
    ...state,
    mode: "paused",
    remainingMs: Math.max(0, state.endsAt - now),
    endsAt: null,
  };
}

export function toggle(state: TimerSnapshot, now: number, d: Durations): TimerSnapshot {
  return state.mode === "running" ? pause(state, now) : start(state, now, d);
}

export function reset(state: TimerSnapshot, d: Durations): TimerSnapshot {
  return {
    ...state,
    phase: "focus",
    mode: "idle",
    endsAt: null,
    remainingMs: durationFor("focus", d),
    startedAt: null,
    lastTickAt: null,
  };
}

export function nextPhaseOf(
  phase: Phase,
  focusInCycle: number,
  longBreakEvery: number,
): Phase {
  if (phase === "focus") {
    return focusInCycle >= longBreakEvery ? "longBreak" : "shortBreak";
  }
  return "focus";
}

export function skip(
  state: TimerSnapshot,
  now: number,
  d: Durations,
  opts: AdvanceOptions,
): TimerSnapshot {
  void now;
  void opts;

  // Skip advances the phase but never logs a focus session, so it has to
  // consume the cycle slot itself. Skipping also never auto-starts: the user
  // explicitly dismissed the current phase.
  const focusInCycle =
    state.phase === "focus" ? state.focusInCycle + 1 : state.focusInCycle;
  const phase = nextPhaseOf(state.phase, focusInCycle, d.longBreakEvery);

  return {
    ...state,
    phase,
    mode: "idle",
    endsAt: null,
    remainingMs: durationFor(phase, d),
    focusInCycle: phase === "longBreak" ? 0 : focusInCycle,
    startedAt: null,
  };
}

export function advancePhase(
  state: TimerSnapshot,
  d: Durations,
  opts: AdvanceOptions,
): TimerSnapshot {
  // The caller (tick) has already incremented the focus cycle counters, so
  // this helper only picks the next phase and resets the cycle on a long break.
  const phase = nextPhaseOf(state.phase, state.focusInCycle, d.longBreakEvery);
  const focusInCycle = phase === "longBreak" ? 0 : state.focusInCycle;
  const remainingMs = durationFor(phase, d);
  const autoStart = phase === "focus" ? opts.autoStartFocus : opts.autoStartBreaks;
  const boundary = state.endsAt;

  if (autoStart && boundary !== null) {
    return {
      ...state,
      phase,
      mode: "running",
      endsAt: boundary + remainingMs,
      remainingMs,
      focusInCycle,
      startedAt: boundary,
    };
  }

  return {
    ...state,
    phase,
    mode: "idle",
    endsAt: null,
    remainingMs,
    focusInCycle,
    startedAt: null,
  };
}

export function tick(
  state: TimerSnapshot,
  now: number,
  d: Durations,
  opts: AdvanceOptions,
): TickResult {
  if (state.mode !== "running" || state.endsAt === null) {
    return { state: { ...state, lastTickAt: now }, completed: null, changed: false };
  }

  const endsAt = state.endsAt;
  if (now < endsAt) {
    return { state: { ...state, lastTickAt: now }, completed: null, changed: false };
  }

  // Edge: if the app slept for multiple phases, complete only the single
  // elapsed phase in this tick. Chaining completions would fabricate focus
  // sessions the user never actually worked through.
  let completed: CompletedSession | null = null;
  let completedFocus = state.completedFocus;
  let focusInCycle = state.focusInCycle;

  if (state.phase === "focus") {
    const startedAt = state.startedAt ?? endsAt - durationFor("focus", d);
    completed = {
      id: `focus-${endsAt}`,
      phase: "focus",
      startedAt,
      endedAt: endsAt,
      plannedMs: durationFor("focus", d),
      actualMs: Math.max(0, endsAt - startedAt),
    };
    completedFocus += 1;
    focusInCycle += 1;
  }

  const phase = nextPhaseOf(state.phase, focusInCycle, d.longBreakEvery);
  if (phase === "longBreak") focusInCycle = 0;
  const remainingMs = durationFor(phase, d);
  const autoStart = phase === "focus" ? opts.autoStartFocus : opts.autoStartBreaks;

  return {
    state: {
      phase,
      mode: autoStart ? "running" : "idle",
      // Continue from the scheduled boundary, not `now`, so a late tick does
      // not accumulate drift.
      endsAt: autoStart ? endsAt + remainingMs : null,
      remainingMs,
      completedFocus,
      focusInCycle,
      startedAt: autoStart ? endsAt : null,
      lastTickAt: now,
    },
    completed,
    changed: true,
  };
}

export function formatRemaining(ms: number): string {
  const totalSeconds = Math.ceil(Math.max(0, ms) / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (n: number): string => String(n).padStart(2, "0");

  if (hours >= 1) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function progress(
  state: TimerSnapshot,
  now: number,
  d: Durations,
): number {
  const total = durationFor(state.phase, d);
  if (total <= 0) return 1;
  const elapsed = total - getRemainingMs(state, now);
  return Math.min(1, Math.max(0, elapsed / total));
}

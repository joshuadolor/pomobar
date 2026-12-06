import { describe, expect, it } from "vitest";
import {
  DEFAULT_DURATIONS,
  advancePhase,
  createInitialState,
  durationFor,
  formatRemaining,
  getRemainingMs,
  nextPhaseOf,
  pause,
  progress,
  reset,
  skip,
  start,
  tick,
  toggle,
} from "@domain/timer";
import type { AdvanceOptions, Durations, TimerSnapshot } from "@domain/types";

const D: Durations = {
  focusMs: 25 * 60_000,
  shortBreakMs: 5 * 60_000,
  longBreakMs: 15 * 60_000,
  longBreakEvery: 4,
};

const NO_AUTO: AdvanceOptions = { autoStartBreaks: false, autoStartFocus: false };
const AUTO_BREAKS: AdvanceOptions = { autoStartBreaks: true, autoStartFocus: false };
const AUTO_FOCUS: AdvanceOptions = { autoStartBreaks: false, autoStartFocus: true };

const T0 = 1_700_000_000_000;

function running(overrides: Partial<TimerSnapshot> = {}): TimerSnapshot {
  return {
    ...createInitialState(D),
    mode: "running",
    endsAt: T0 + D.focusMs,
    ...overrides,
  };
}

describe("createInitialState", () => {
  it("starts idle in focus with the full focus duration", () => {
    const state = createInitialState(D);
    expect(state).toEqual({
      phase: "focus",
      mode: "idle",
      endsAt: null,
      remainingMs: D.focusMs,
      completedFocus: 0,
      focusInCycle: 0,
      startedAt: null,
      lastTickAt: null,
    });
  });

  it("uses the default durations when none are given", () => {
    expect(createInitialState().remainingMs).toBe(DEFAULT_DURATIONS.focusMs);
  });

  it("uses custom durations", () => {
    const custom: Durations = {
      focusMs: 1_000,
      shortBreakMs: 500,
      longBreakMs: 2_000,
      longBreakEvery: 2,
    };
    expect(createInitialState(custom).remainingMs).toBe(1_000);
  });
});

describe("durationFor", () => {
  it("maps each phase to its duration", () => {
    expect(durationFor("focus", D)).toBe(D.focusMs);
    expect(durationFor("shortBreak", D)).toBe(D.shortBreakMs);
    expect(durationFor("longBreak", D)).toBe(D.longBreakMs);
  });
});

describe("start", () => {
  it("sets endsAt from the current remaining time and records startedAt", () => {
    const state = start(createInitialState(D), T0, D);
    expect(state.mode).toBe("running");
    expect(state.endsAt).toBe(T0 + D.focusMs);
    expect(state.remainingMs).toBe(D.focusMs);
    expect(state.startedAt).toBe(T0);
  });

  it("is idempotent while running", () => {
    const started = start(createInitialState(D), T0, D);
    expect(start(started, T0 + 5_000, D)).toEqual(started);
  });

  it("resumes a paused timer from its remaining time", () => {
    const paused: TimerSnapshot = {
      ...createInitialState(D),
      mode: "paused",
      remainingMs: 600_000,
      startedAt: T0 - 100_000,
    };
    const resumed = start(paused, T0, D);
    expect(resumed.mode).toBe("running");
    expect(resumed.endsAt).toBe(T0 + 600_000);
    expect(resumed.startedAt).toBe(T0 - 100_000);
  });

  it("sets startedAt for a break even when a previous start exists", () => {
    const breakState: TimerSnapshot = {
      ...createInitialState(D),
      phase: "shortBreak",
      remainingMs: D.shortBreakMs,
      startedAt: T0 - 999,
    };
    expect(start(breakState, T0, D).startedAt).toBe(T0);
  });
});

describe("pause", () => {
  it("captures the remaining time and clears endsAt", () => {
    const paused = pause(running(), T0 + 60_000);
    expect(paused.mode).toBe("paused");
    expect(paused.remainingMs).toBe(D.focusMs - 60_000);
    expect(paused.endsAt).toBeNull();
  });

  it("leaves idle and paused states untouched", () => {
    const idle = createInitialState(D);
    expect(pause(idle, T0)).toBe(idle);
  });

  it("clamps remaining at zero when already expired", () => {
    expect(pause(running(), T0 + D.focusMs + 10).remainingMs).toBe(0);
  });
});

describe("toggle", () => {
  it("pauses a running timer", () => {
    expect(toggle(running(), T0 + 1_000, D).mode).toBe("paused");
  });

  it("starts an idle timer", () => {
    expect(toggle(createInitialState(D), T0, D).mode).toBe("running");
  });

  it("resumes a paused timer", () => {
    const paused: TimerSnapshot = {
      ...createInitialState(D),
      mode: "paused",
      remainingMs: 1_000,
    };
    expect(toggle(paused, T0, D).mode).toBe("running");
  });
});

describe("reset", () => {
  it("returns to a full idle focus phase but keeps counters", () => {
    const state: TimerSnapshot = {
      ...createInitialState(D),
      phase: "longBreak",
      mode: "paused",
      remainingMs: 1_234,
      completedFocus: 3,
      focusInCycle: 2,
      startedAt: T0,
      lastTickAt: T0,
    };
    const next = reset(state, D);
    expect(next.phase).toBe("focus");
    expect(next.mode).toBe("idle");
    expect(next.remainingMs).toBe(D.focusMs);
    expect(next.endsAt).toBeNull();
    expect(next.startedAt).toBeNull();
    expect(next.completedFocus).toBe(3);
    expect(next.focusInCycle).toBe(2);
  });
});

describe("skip", () => {
  it("moves focus to shortBreak and consumes a cycle slot", () => {
    const next = skip(createInitialState(D), T0, D, NO_AUTO);
    expect(next.phase).toBe("shortBreak");
    expect(next.mode).toBe("idle");
    expect(next.focusInCycle).toBe(1);
    expect(next.remainingMs).toBe(D.shortBreakMs);
  });

  it("moves the fourth focus to a long break and resets the cycle", () => {
    const state: TimerSnapshot = { ...createInitialState(D), focusInCycle: 3 };
    const next = skip(state, T0, D, NO_AUTO);
    expect(next.phase).toBe("longBreak");
    expect(next.focusInCycle).toBe(0);
    expect(next.remainingMs).toBe(D.longBreakMs);
  });

  it("moves any break back to focus without touching the cycle", () => {
    const state: TimerSnapshot = {
      ...createInitialState(D),
      phase: "shortBreak",
      focusInCycle: 2,
    };
    const next = skip(state, T0, D, NO_AUTO);
    expect(next.phase).toBe("focus");
    expect(next.focusInCycle).toBe(2);
    expect(next.remainingMs).toBe(D.focusMs);
  });

  it("never auto-starts even when auto options are enabled", () => {
    const next = skip(createInitialState(D), T0, D, {
      autoStartBreaks: true,
      autoStartFocus: true,
    });
    expect(next.mode).toBe("idle");
    expect(next.endsAt).toBeNull();
  });

  it("clears startedAt", () => {
    const state: TimerSnapshot = { ...createInitialState(D), startedAt: T0 - 5 };
    expect(skip(state, T0, D, NO_AUTO).startedAt).toBeNull();
  });
});

describe("advancePhase", () => {
  it("uses the already-incremented cycle to pick a phase", () => {
    const state: TimerSnapshot = {
      ...running(),
      focusInCycle: 4,
    };
    const next = advancePhase(state, D, NO_AUTO);
    expect(next.phase).toBe("longBreak");
    expect(next.focusInCycle).toBe(0);
  });
});

describe("tick", () => {
  it("reports no change when not running", () => {
    const result = tick(createInitialState(D), T0, D, NO_AUTO);
    expect(result.changed).toBe(false);
    expect(result.completed).toBeNull();
    expect(result.state.lastTickAt).toBe(T0);
    expect(result.state.mode).toBe("idle");
  });

  it("reports no change before the deadline and records the tick time", () => {
    const state = running();
    const result = tick(state, T0 + 1_000, D, NO_AUTO);
    expect(result.changed).toBe(false);
    expect(result.completed).toBeNull();
    expect(result.state.endsAt).toBe(state.endsAt);
    expect(result.state.lastTickAt).toBe(T0 + 1_000);
  });

  it("completes focus, logs the session and increments counters", () => {
    const endsAt = T0 + D.focusMs;
    const state: TimerSnapshot = {
      ...running({ endsAt, startedAt: T0 - 5_000, completedFocus: 2, focusInCycle: 1 }),
    };
    const result = tick(state, endsAt, D, NO_AUTO);
    expect(result.changed).toBe(true);
    expect(result.completed).toEqual({
      id: `focus-${endsAt}`,
      phase: "focus",
      startedAt: T0 - 5_000,
      endedAt: endsAt,
      plannedMs: D.focusMs,
      actualMs: D.focusMs + 5_000,
    });
    expect(result.state.phase).toBe("shortBreak");
    expect(result.state.mode).toBe("idle");
    expect(result.state.completedFocus).toBe(3);
    expect(result.state.focusInCycle).toBe(2);
  });

  it("falls back to the planned start when startedAt is missing", () => {
    const endsAt = T0 + D.focusMs;
    const state = running({ endsAt, startedAt: null });
    const result = tick(state, endsAt, D, NO_AUTO);
    expect(result.completed?.startedAt).toBe(endsAt - D.focusMs);
    expect(result.completed?.actualMs).toBe(D.focusMs);
  });

  it("logs nothing when a break completes", () => {
    const endsAt = T0 + D.shortBreakMs;
    const state: TimerSnapshot = {
      ...createInitialState(D),
      phase: "shortBreak",
      mode: "running",
      endsAt,
      remainingMs: D.shortBreakMs,
      completedFocus: 2,
      focusInCycle: 2,
    };
    const result = tick(state, endsAt, D, NO_AUTO);
    expect(result.completed).toBeNull();
    expect(result.changed).toBe(true);
    expect(result.state.phase).toBe("focus");
    expect(result.state.completedFocus).toBe(2);
    expect(result.state.focusInCycle).toBe(2);
  });

  it("auto-starts a break when autoStartBreaks is on", () => {
    const endsAt = T0 + D.focusMs;
    const state = running({ endsAt });
    const result = tick(state, endsAt, D, AUTO_BREAKS);
    expect(result.state.phase).toBe("shortBreak");
    expect(result.state.mode).toBe("running");
    expect(result.state.endsAt).toBe(endsAt + D.shortBreakMs);
    expect(result.state.startedAt).toBe(endsAt);
  });

  it("auto-starts focus when autoStartFocus is on", () => {
    const endsAt = T0 + D.shortBreakMs;
    const state: TimerSnapshot = {
      ...createInitialState(D),
      phase: "shortBreak",
      mode: "running",
      endsAt,
      remainingMs: D.shortBreakMs,
    };
    const result = tick(state, endsAt, D, AUTO_FOCUS);
    expect(result.state.phase).toBe("focus");
    expect(result.state.mode).toBe("running");
    expect(result.state.endsAt).toBe(endsAt + D.focusMs);
  });

  it("does not drift when ticked late", () => {
    const endsAt = T0 + D.focusMs;
    const state = running({ endsAt });
    const result = tick(state, endsAt + 9 * 60_000, D, AUTO_BREAKS);
    expect(result.state.endsAt).toBe(endsAt + D.shortBreakMs);
  });

  it("enters a long break after the configured number of focus sessions", () => {
    const endsAt = T0 + D.focusMs;
    const state = running({ endsAt, focusInCycle: 3, completedFocus: 3 });
    const result = tick(state, endsAt, D, NO_AUTO);
    expect(result.state.phase).toBe("longBreak");
    expect(result.state.focusInCycle).toBe(0);
    expect(result.state.completedFocus).toBe(4);
    expect(result.state.remainingMs).toBe(D.longBreakMs);
  });

  it("completes only one phase even after a long sleep", () => {
    const endsAt = T0 + D.focusMs;
    const state = running({ endsAt });
    const result = tick(state, endsAt + 3 * D.focusMs, D, {
      autoStartBreaks: true,
      autoStartFocus: true,
    });
    expect(result.completed).not.toBeNull();
    expect(result.state.phase).toBe("shortBreak");
    expect(result.state.completedFocus).toBe(1);
  });
});

describe("formatRemaining", () => {
  it("formats zero", () => {
    expect(formatRemaining(0)).toBe("00:00");
  });

  it("rounds partial seconds up", () => {
    expect(formatRemaining(59_600)).toBe("01:00");
  });

  it("formats a full focus block", () => {
    expect(formatRemaining(25 * 60_000)).toBe("25:00");
  });

  it("uses h:mm:ss for an hour or more", () => {
    expect(formatRemaining(3_661_000)).toBe("1:01:01");
  });

  it("clamps negatives", () => {
    expect(formatRemaining(-500)).toBe("00:00");
  });
});

describe("progress", () => {
  it("is zero for an untouched timer", () => {
    expect(progress(createInitialState(D), T0, D)).toBe(0);
  });

  it("is one half at the halfway point", () => {
    const state = running({ endsAt: T0 + D.focusMs / 2 });
    expect(progress(state, T0, D)).toBeCloseTo(0.5);
  });

  it("is clamped to one after the deadline", () => {
    expect(progress(running(), T0 + D.focusMs * 2, D)).toBe(1);
  });

  it("uses remaining time when paused", () => {
    const state: TimerSnapshot = {
      ...createInitialState(D),
      mode: "paused",
      remainingMs: D.focusMs / 4,
    };
    expect(progress(state, T0, D)).toBeCloseTo(0.75);
  });
});

describe("getRemainingMs", () => {
  it("clamps to zero once the deadline passes", () => {
    expect(getRemainingMs(running(), T0 + D.focusMs + 1)).toBe(0);
  });

  it("returns stored remaining time when idle", () => {
    expect(getRemainingMs(createInitialState(D), T0)).toBe(D.focusMs);
  });

  it("returns stored remaining time when paused", () => {
    const state: TimerSnapshot = {
      ...createInitialState(D),
      mode: "paused",
      remainingMs: 42,
    };
    expect(getRemainingMs(state, T0)).toBe(42);
  });
});

describe("nextPhaseOf", () => {
  it("goes to a short break before the cycle is complete", () => {
    expect(nextPhaseOf("focus", 1, 4)).toBe("shortBreak");
  });

  it("goes to a long break when the cycle is complete", () => {
    expect(nextPhaseOf("focus", 4, 4)).toBe("longBreak");
  });

  it("goes back to focus after any break", () => {
    expect(nextPhaseOf("shortBreak", 2, 4)).toBe("focus");
    expect(nextPhaseOf("longBreak", 0, 4)).toBe("focus");
  });
});

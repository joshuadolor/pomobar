export type Phase = "focus" | "shortBreak" | "longBreak";
export type Mode = "idle" | "running" | "paused";

export interface Durations {
  focusMs: number;
  shortBreakMs: number;
  longBreakMs: number;
  longBreakEvery: number; // completed focus sessions per cycle, >= 1
}

export interface TimerSnapshot {
  phase: Phase;
  mode: Mode;
  endsAt: number | null; // epoch ms, only when running
  remainingMs: number; // ms left; authoritative when idle/paused
  completedFocus: number; // total focus sessions completed since install
  focusInCycle: number; // 0..longBreakEvery-1
  startedAt: number | null; // epoch ms of current/last focus session start
  lastTickAt: number | null; // epoch ms of last tick processed
}

export interface CompletedSession {
  id: string; // `${phase}-${endsAt}` style, stable
  phase: Phase;
  startedAt: number;
  endedAt: number;
  plannedMs: number;
  actualMs: number;
}

export interface AdvanceOptions {
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
}

export interface TickResult {
  state: TimerSnapshot;
  completed: CompletedSession | null;
  changed: boolean;
}

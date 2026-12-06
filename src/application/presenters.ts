import { formatRemaining, getRemainingMs } from "@domain/index";
import type { Phase, Settings, TimerSnapshot } from "@domain/index";

export function phaseLabel(phase: Phase): string {
  switch (phase) {
    case "focus":
      return "Focus";
    case "shortBreak":
      return "Short break";
    case "longBreak":
      return "Long break";
  }
}

export function trayTitle(
  state: TimerSnapshot,
  now: number,
  settings: Settings,
): string {
  if (!settings.showTrayTime) return "";
  return formatRemaining(getRemainingMs(state, now)).slice(0, 10);
}

export function statusLine(state: TimerSnapshot, now: number): string {
  if (state.mode === "running") {
    return `${phaseLabel(state.phase)} · ${formatRemaining(
      getRemainingMs(state, now),
    )} left`;
  }
  if (state.mode === "paused") return "Paused";
  return "Idle";
}

export interface MenuLayout {
  startLabel: string;
  canPause: boolean;
  canSkip: boolean;
}

export function menuLayout(state: TimerSnapshot): MenuLayout {
  const running = state.mode === "running";
  return {
    startLabel: running ? "Pause" : "Start",
    canPause: running,
    canSkip: true,
  };
}

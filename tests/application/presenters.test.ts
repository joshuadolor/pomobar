import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@domain/settings";
import type { TimerSnapshot } from "@domain/types";
import {
  menuLayout,
  phaseLabel,
  statusLine,
  trayTitle,
} from "@application/presenters";

const NOW = 1_000_000;

const idle: TimerSnapshot = {
  phase: "focus",
  mode: "idle",
  endsAt: null,
  remainingMs: 25 * 60_000,
  completedFocus: 0,
  focusInCycle: 0,
  startedAt: null,
  lastTickAt: null,
};

const running: TimerSnapshot = {
  ...idle,
  mode: "running",
  endsAt: NOW + 24 * 60_000 + 12_000,
};

const paused: TimerSnapshot = {
  ...idle,
  mode: "paused",
  remainingMs: 10 * 60_000,
};

describe("trayTitle", () => {
  it("returns an empty string when showTrayTime is off", () => {
    expect(
      trayTitle(running, NOW, { ...DEFAULT_SETTINGS, showTrayTime: false }),
    ).toBe("");
  });

  it("formats mm:ss and h:mm:ss", () => {
    expect(trayTitle(running, NOW, DEFAULT_SETTINGS)).toBe("24:12");

    const long: TimerSnapshot = {
      ...running,
      endsAt: NOW + (2 * 3600 + 3 * 60 + 4) * 1000,
    };
    expect(trayTitle(long, NOW, DEFAULT_SETTINGS)).toBe("2:03:04");
  });

  it("never exceeds ten characters", () => {
    const huge: TimerSnapshot = { ...running, endsAt: NOW + 999 * 3600 * 1000 };
    expect(trayTitle(huge, NOW, DEFAULT_SETTINGS).length).toBeLessThanOrEqual(10);
  });
});

describe("statusLine", () => {
  it("describes running, paused and idle states", () => {
    expect(statusLine(running, NOW)).toBe("Focus · 24:12 left");
    expect(statusLine(paused, NOW)).toBe("Paused");
    expect(statusLine(idle, NOW)).toBe("Idle");
  });
});

describe("phaseLabel", () => {
  it("labels each phase", () => {
    expect(phaseLabel("focus")).toBe("Focus");
    expect(phaseLabel("shortBreak")).toBe("Short break");
    expect(phaseLabel("longBreak")).toBe("Long break");
  });
});

describe("menuLayout", () => {
  it("offers Pause only while running", () => {
    const run = menuLayout(running);
    expect(run.startLabel).toBe("Pause");
    expect(run.canPause).toBe(true);

    const rest = menuLayout(idle);
    expect(rest.startLabel).toBe("Start");
    expect(rest.canPause).toBe(false);
    expect(menuLayout(paused).startLabel).toBe("Start");
  });
});

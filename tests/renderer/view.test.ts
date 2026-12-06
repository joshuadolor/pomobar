import { describe, expect, it } from "vitest";
import type { DayStat, StatsSummary } from "@domain/stats";
import {
  INVALID_LINK_MESSAGE,
  clampSetting,
  formatClock,
  headlineFor,
  primaryLabel,
  sessionsLabel,
  streakLabel,
  validateLinkInput,
  weekBars,
} from "../../src/renderer/src/lib/view";

const days = (minutes: number[]): DayStat[] =>
  minutes.map((value, index) => ({
    date: `2026-12-0${index + 1}`,
    focusMinutes: value,
    sessions: value > 0 ? 1 : 0,
  }));

const summary = (minutes: number[], today = { sessions: 3, minutes: 75 }): StatsSummary => ({
  todaySessions: today.sessions,
  todayMinutes: today.minutes,
  last7Days: days(minutes),
  streakDays: 4,
  totalSessions: 12,
  totalMinutes: 300,
});

describe("headlineFor", () => {
  it("labels the focus session position in the cycle", () => {
    expect(headlineFor("focus", 1, 4)).toBe("Focus · session 2 of 4");
    expect(headlineFor("focus", 0, 4)).toBe("Focus · session 1 of 4");
  });

  it("clamps focusInCycle into the cycle range", () => {
    expect(headlineFor("focus", 9, 4)).toBe("Focus · session 4 of 4");
    expect(headlineFor("focus", -2, 4)).toBe("Focus · session 1 of 4");
  });

  it("labels breaks", () => {
    expect(headlineFor("shortBreak", 0, 4)).toBe("Short break");
    expect(headlineFor("longBreak", 3, 4)).toBe("Long break");
  });
});

describe("primaryLabel", () => {
  it("covers running, paused and idle variants", () => {
    expect(primaryLabel("running", "focus")).toBe("Pause");
    expect(primaryLabel("paused", "focus")).toBe("Resume");
    expect(primaryLabel("idle", "focus")).toBe("Start focus");
    expect(primaryLabel("idle", "shortBreak")).toBe("Start break");
    expect(primaryLabel("idle", "longBreak")).toBe("Start break");
    expect(primaryLabel("paused", "shortBreak")).toBe("Resume");
  });
});

describe("sessionsLabel", () => {
  it("pluralises sessions", () => {
    expect(sessionsLabel(3, 75)).toBe("3 sessions · 75 min");
    expect(sessionsLabel(1, 25)).toBe("1 session · 25 min");
    expect(sessionsLabel(0, 0)).toBe("0 sessions · 0 min");
  });
});

describe("streakLabel", () => {
  it("formats a streak", () => {
    expect(streakLabel(4)).toBe("4-day streak");
    expect(streakLabel(1)).toBe("1-day streak");
    expect(streakLabel(0)).toBe("0-day streak");
  });
});

describe("validateLinkInput", () => {
  it("accepts a watch URL and normalises it", () => {
    const result = validateLinkInput("https://www.youtube.com/watch?v=jfKfPfyJRdk&t=90");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.link.videoId).toBe("jfKfPfyJRdk");
      expect(result.link.startSeconds).toBe(90);
    }
  });

  it("rejects empty and non-YouTube input", () => {
    expect(validateLinkInput("   ")).toEqual({
      ok: false,
      message: INVALID_LINK_MESSAGE,
    });
    expect(validateLinkInput("https://vimeo.com/123")).toEqual({
      ok: false,
      message: INVALID_LINK_MESSAGE,
    });
  });

  it("accepts a bare video id", () => {
    const result = validateLinkInput("jfKfPfyJRdk");
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.link.videoId).toBe("jfKfPfyJRdk");
  });
});

describe("clampSetting", () => {
  it("clamps each field to its bounds", () => {
    expect(clampSetting("focusMinutes", 0)).toBe(1);
    expect(clampSetting("focusMinutes", 400)).toBe(180);
    expect(clampSetting("shortBreakMinutes", 90)).toBe(60);
    expect(clampSetting("longBreakMinutes", 0)).toBe(1);
    expect(clampSetting("longBreakEvery", 99)).toBe(12);
  });

  it("rounds and rejects NaN", () => {
    expect(clampSetting("focusMinutes", 24.6)).toBe(25);
    expect(clampSetting("focusMinutes", Number.NaN)).toBeNull();
    expect(clampSetting("longBreakEvery", Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("weekBars", () => {
  it("returns seven bars scaled to the busiest day", () => {
    const bars = weekBars(summary([50, 0, 75, 25, 100, 50, 75]));
    expect(bars).toHaveLength(7);
    expect(bars[4]?.minutes).toBe(100);
    expect(bars[4]?.percent).toBe(100);
    expect(bars[0]?.percent).toBe(50);
    expect(bars[1]?.percent).toBe(0);
    expect(bars.every((bar) => bar.percent >= 0 && bar.percent <= 100)).toBe(true);
    expect(bars.every((bar) => bar.label.length > 0)).toBe(true);
  });

  it("handles an empty week without dividing by zero", () => {
    const bars = weekBars(summary([0, 0, 0, 0, 0, 0, 0], { sessions: 0, minutes: 0 }));
    expect(bars.map((bar) => bar.percent)).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });
});

describe("formatClock", () => {
  it("delegates to the domain formatter", () => {
    expect(formatClock(0)).toBe("00:00");
    expect(formatClock(59_600)).toBe("01:00");
    expect(formatClock(25 * 60_000)).toBe("25:00");
    expect(formatClock(3_600_000 + 2 * 60_000 + 4_000)).toBe("1:02:04");
  });
});

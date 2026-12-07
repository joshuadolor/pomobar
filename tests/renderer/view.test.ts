import { describe, expect, it } from "vitest";
import type { DayStat, StatsSummary } from "@domain/stats";
import {
  INVALID_LINK_MESSAGE,
  clampSetting,
  cycleSegments,
  formatClock,
  headlineFor,
  needsPlayerAttention,
  primaryLabel,
  formatAccelerator,
  sessionsLabel,
  streakLabel,
  thumbnailMode,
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
    expect(headlineFor("focus", 1, 4)).toBe("Session 2 of 4");
    expect(headlineFor("focus", 0, 4)).toBe("Session 1 of 4");
  });

  it("clamps focusInCycle into the cycle range", () => {
    expect(headlineFor("focus", 9, 4)).toBe("Session 4 of 4");
    expect(headlineFor("focus", -2, 4)).toBe("Session 1 of 4");
  });

  it("labels breaks", () => {
    expect(headlineFor("shortBreak", 0, 4)).toBe("Short break");
    expect(headlineFor("longBreak", 3, 4)).toBe("Long break");
  });
});

describe("cycleSegments", () => {
  it("marks completed and current focus segments", () => {
    expect(cycleSegments("focus", "running", 1, 4)).toEqual([
      "complete",
      "current",
      "upcoming",
      "upcoming",
    ]);
  });

  it("shows no current segment while idle focus has not started", () => {
    expect(cycleSegments("focus", "idle", 2, 4)).toEqual([
      "complete",
      "complete",
      "upcoming",
      "upcoming",
    ]);
  });

  it("marks the break itself as the current segment", () => {
    expect(cycleSegments("shortBreak", "running", 2, 4)).toEqual([
      "complete",
      "complete",
      "current",
      "upcoming",
    ]);
    expect(cycleSegments("longBreak", "idle", 4, 4)).toEqual([
      "complete",
      "complete",
      "complete",
      "complete",
    ]);
  });

  it("caps the strip at eight segments", () => {
    expect(cycleSegments("focus", "running", 9, 12)).toHaveLength(8);
  });
});

describe("thumbnailMode", () => {
  it("uses the image, falls back on error, and has no tile without a link", () => {
    const link = { url: "https://youtu.be/jfKfPfyJRdk", videoId: "jfKfPfyJRdk", playlistId: null, startSeconds: 0 };
    expect(thumbnailMode(link, false)).toBe("image");
    expect(thumbnailMode(link, true)).toBe("fallback");
    expect(thumbnailMode(null, true)).toBe("none");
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

describe("needsPlayerAttention", () => {
  it("stays quiet during the first 12 seconds of loading", () => {
    expect(needsPlayerAttention("loading", 0)).toBe(false);
    expect(needsPlayerAttention("loading", 11)).toBe(false);
  });

  it("asks for attention once loading passes 12 seconds", () => {
    expect(needsPlayerAttention("loading", 12)).toBe(true);
    expect(needsPlayerAttention("loading", 30)).toBe(true);
  });

  it("always surfaces an error, regardless of elapsed time", () => {
    expect(needsPlayerAttention("error", 0)).toBe(true);
    expect(needsPlayerAttention("error", 99)).toBe(true);
  });

  it("never nags while playing, paused or idle", () => {
    expect(needsPlayerAttention("playing", 40)).toBe(false);
    expect(needsPlayerAttention("paused", 40)).toBe(false);
    expect(needsPlayerAttention("idle", 40)).toBe(false);
  });
});

describe("formatAccelerator", () => {
  it("shows the macOS glyphs on darwin and the portable form elsewhere", () => {
    expect(formatAccelerator("darwin")).toBe("⌥⌘P");
    expect(formatAccelerator("win32")).toBe("Alt+Ctrl+P");
    expect(formatAccelerator("linux")).toBe("Alt+Ctrl+P");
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
  });

  it("reads naturally when there is no streak yet", () => {
    expect(streakLabel(0)).toBe("no streak yet");
    expect(streakLabel(-3)).toBe("no streak yet");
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

import { describe, expect, it } from "vitest";
import { localDateKey, summarize } from "@domain/stats";
import type { SessionRecord } from "@domain/stats";
import type { Phase } from "@domain/types";

const at = (year: number, month: number, day: number, hour = 12, minute = 0): number =>
  new Date(year, month - 1, day, hour, minute).getTime();

function rec(
  id: string,
  phase: Phase,
  endedAt: number,
  actualMs: number,
): SessionRecord {
  return {
    id,
    phase,
    startedAt: endedAt - actualMs,
    endedAt,
    plannedMs: actualMs,
    actualMs,
  };
}

describe("localDateKey", () => {
  it("zero-pads the local date", () => {
    expect(localDateKey(at(2026, 1, 5, 9, 8))).toBe("2026-01-05");
  });

  it("uses local midnight boundaries", () => {
    expect(localDateKey(at(2026, 1, 5, 23, 59))).toBe("2026-01-05");
    expect(localDateKey(at(2026, 1, 6, 0, 1))).toBe("2026-01-06");
  });
});

describe("summarize", () => {
  const now = at(2026, 1, 15);

  it("returns zeroes and seven ordered days for no sessions", () => {
    const summary = summarize([], now);
    expect(summary.todaySessions).toBe(0);
    expect(summary.todayMinutes).toBe(0);
    expect(summary.streakDays).toBe(0);
    expect(summary.totalSessions).toBe(0);
    expect(summary.totalMinutes).toBe(0);
    expect(summary.last7Days).toHaveLength(7);
    expect(summary.last7Days.map((day) => day.date)).toEqual([
      "2026-01-09",
      "2026-01-10",
      "2026-01-11",
      "2026-01-12",
      "2026-01-13",
      "2026-01-14",
      "2026-01-15",
    ]);
    expect(summary.last7Days.every((day) => day.sessions === 0)).toBe(true);
  });

  it("ignores non-focus records", () => {
    const summary = summarize(
      [
        rec("f1", "focus", at(2026, 1, 15, 10), 25 * 60_000),
        rec("b1", "shortBreak", at(2026, 1, 15, 11), 5 * 60_000),
        rec("b2", "longBreak", at(2026, 1, 15, 12), 15 * 60_000),
      ],
      now,
    );
    expect(summary.totalSessions).toBe(1);
    expect(summary.todaySessions).toBe(1);
    expect(summary.totalMinutes).toBe(25);
  });

  it("groups sessions by their local day across midnight", () => {
    const summary = summarize(
      [
        rec("late", "focus", at(2026, 1, 14, 23, 59), 30 * 60_000),
        rec("early", "focus", at(2026, 1, 15, 0, 1), 20 * 60_000),
      ],
      now,
    );
    const byDate = new Map(summary.last7Days.map((day) => [day.date, day]));
    expect(byDate.get("2026-01-14")).toEqual({
      date: "2026-01-14",
      focusMinutes: 30,
      sessions: 1,
    });
    expect(byDate.get("2026-01-15")).toEqual({
      date: "2026-01-15",
      focusMinutes: 20,
      sessions: 1,
    });
    expect(summary.todaySessions).toBe(1);
    expect(summary.todayMinutes).toBe(20);
  });

  it("counts a streak with a gap", () => {
    const summary = summarize(
      [
        rec("d15", "focus", at(2026, 1, 15), 25 * 60_000),
        rec("d14", "focus", at(2026, 1, 14), 25 * 60_000),
        rec("d13", "focus", at(2026, 1, 13), 25 * 60_000),
        rec("d10", "focus", at(2026, 1, 10), 25 * 60_000),
      ],
      now,
    );
    expect(summary.streakDays).toBe(3);
  });

  it("keeps a streak alive when the last session was yesterday", () => {
    const summary = summarize(
      [
        rec("d14", "focus", at(2026, 1, 14), 25 * 60_000),
        rec("d13", "focus", at(2026, 1, 13), 25 * 60_000),
      ],
      now,
    );
    expect(summary.todaySessions).toBe(0);
    expect(summary.streakDays).toBe(2);
  });

  it("breaks the streak when neither today nor yesterday has a session", () => {
    const summary = summarize(
      [rec("d10", "focus", at(2026, 1, 10), 25 * 60_000)],
      now,
    );
    expect(summary.streakDays).toBe(0);
  });

  it("totals every focus session over all time", () => {
    const summary = summarize(
      [
        rec("old", "focus", at(2025, 12, 1), 50 * 60_000),
        rec("new", "focus", at(2026, 1, 15), 25 * 60_000),
      ],
      now,
    );
    expect(summary.totalSessions).toBe(2);
    expect(summary.totalMinutes).toBe(75);
    expect(summary.todayMinutes).toBe(25);
  });

  it("sums milliseconds before rounding minutes once", () => {
    const summary = summarize(
      [
        rec("a", "focus", at(2026, 1, 15, 9), 30_000),
        rec("b", "focus", at(2026, 1, 15, 10), 30_000),
      ],
      now,
    );
    expect(summary.todayMinutes).toBe(1);
    expect(summary.todaySessions).toBe(2);
    expect(summary.totalMinutes).toBe(1);
  });

  it("clamps negative actual durations to zero", () => {
    const summary = summarize(
      [rec("bad", "focus", at(2026, 1, 15), -5_000)],
      now,
    );
    expect(summary.totalMinutes).toBe(0);
    expect(summary.todaySessions).toBe(1);
  });
});

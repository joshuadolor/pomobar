import { describe, expect, it } from "vitest";
import type { CompletedSession } from "@domain/types";
import type { SessionLog } from "@application/ports";
import { StatsService } from "@application/stats-service";

function session(
  id: string,
  endedAt: number,
  overrides: Partial<CompletedSession> = {},
): CompletedSession {
  return {
    id,
    phase: "focus",
    startedAt: endedAt - 25 * 60_000,
    endedAt,
    plannedMs: 25 * 60_000,
    actualMs: 25 * 60_000,
    ...overrides,
  };
}

function logOf(items: CompletedSession[]): SessionLog {
  return {
    append: async () => undefined,
    all: async () => [...items],
  };
}

const NOW = new Date(2026, 0, 15, 12, 0, 0).getTime();
const DAY = 24 * 60 * 60_000;

describe("StatsService", () => {
  it("aggregates focus sessions into a summary", async () => {
    const service = new StatsService(
      logOf([
        session("a", NOW - 1_000),
        session("b", NOW - DAY, { actualMs: 30 * 60_000 }),
        session("c", NOW - 2 * 60_000, { phase: "shortBreak", actualMs: 5 * 60_000 }),
      ]),
    );

    const summary = await service.summary(NOW);

    expect(summary.todaySessions).toBe(1);
    expect(summary.todayMinutes).toBe(25);
    expect(summary.totalSessions).toBe(2);
    expect(summary.totalMinutes).toBe(55);
    expect(summary.streakDays).toBe(2);
    expect(summary.last7Days).toHaveLength(7);
  });

  it("returns an empty summary when the log read throws", async () => {
    const service = new StatsService({
      append: async () => undefined,
      all: async () => {
        throw new Error("unreadable");
      },
    });

    const summary = await service.summary(NOW);
    expect(summary.totalSessions).toBe(0);
    expect(summary.last7Days).toHaveLength(7);
  });

  it("returns recent sessions newest first and clamps the limit", async () => {
    const service = new StatsService(
      logOf([
        session("old", NOW - 3 * DAY),
        session("newest", NOW - 1_000),
        session("middle", NOW - DAY),
      ]),
    );

    expect((await service.recent(10)).map((s) => s.id)).toEqual([
      "newest",
      "middle",
      "old",
    ]);
    expect(await service.recent(0)).toHaveLength(1);
    expect(await service.recent(-5)).toHaveLength(1);
    expect(await service.recent(1_000)).toHaveLength(3);
  });
});

import type { Phase } from "./types";

export interface SessionRecord {
  id: string;
  phase: Phase;
  startedAt: number;
  endedAt: number;
  plannedMs: number;
  actualMs: number;
}

export interface DayStat {
  date: string; // local YYYY-MM-DD
  focusMinutes: number;
  sessions: number;
}

export interface StatsSummary {
  todaySessions: number;
  todayMinutes: number;
  last7Days: DayStat[];
  streakDays: number;
  totalSessions: number;
  totalMinutes: number;
}

export function localDateKey(epochMs: number): string {
  const date = new Date(epochMs);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function summarize(sessions: SessionRecord[], now: number): StatsSummary {
  const focusSessions = sessions.filter((session) => session.phase === "focus");

  const byDay = new Map<string, { ms: number; sessions: number }>();
  let totalMs = 0;

  for (const session of focusSessions) {
    const actualMs = Math.max(0, session.actualMs);
    totalMs += actualMs;

    const key = localDateKey(session.endedAt);
    const current = byDay.get(key) ?? { ms: 0, sessions: 0 };
    current.ms += actualMs;
    current.sessions += 1;
    byDay.set(key, current);
  }

  const nowDate = new Date(now);
  const year = nowDate.getFullYear();
  const month = nowDate.getMonth();
  const day = nowDate.getDate();

  const dayOffset = (offset: number): string =>
    localDateKey(new Date(year, month, day - offset).getTime());

  const last7Days: DayStat[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const key = dayOffset(offset);
    const entry = byDay.get(key);
    last7Days.push({
      date: key,
      focusMinutes: entry === undefined ? 0 : Math.round(entry.ms / 60_000),
      sessions: entry?.sessions ?? 0,
    });
  }

  const todayKey = dayOffset(0);
  const today = byDay.get(todayKey);

  const hasSessionsOn = (offset: number): boolean =>
    (byDay.get(dayOffset(offset))?.sessions ?? 0) > 0;

  let streakDays = 0;
  if (hasSessionsOn(0)) {
    for (let offset = 0; hasSessionsOn(offset); offset += 1) {
      streakDays += 1;
    }
  } else if (hasSessionsOn(1)) {
    // A streak stays alive until the current day is over.
    for (let offset = 1; hasSessionsOn(offset); offset += 1) {
      streakDays += 1;
    }
  }

  return {
    todaySessions: today?.sessions ?? 0,
    todayMinutes: today === undefined ? 0 : Math.round(today.ms / 60_000),
    last7Days,
    streakDays,
    totalSessions: focusSessions.length,
    totalMinutes: Math.round(totalMs / 60_000),
  };
}

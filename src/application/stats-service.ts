import { summarize } from "@domain/index";
import type { CompletedSession, StatsSummary } from "@domain/index";
import type { SessionLog } from "./ports";

const MIN_LIMIT = 1;
const MAX_LIMIT = 100;

export class StatsService {
  constructor(private readonly sessions: SessionLog) {}

  async summary(now: number): Promise<StatsSummary> {
    try {
      return summarize(await this.sessions.all(), now);
    } catch {
      return summarize([], now);
    }
  }

  async recent(limit: number): Promise<CompletedSession[]> {
    const clamped = Math.min(
      MAX_LIMIT,
      Math.max(MIN_LIMIT, Math.trunc(limit)),
    );
    const sessions = await this.sessions.all();
    return [...sessions]
      .sort((a, b) => b.endedAt - a.endedAt)
      .slice(0, clamped);
  }
}

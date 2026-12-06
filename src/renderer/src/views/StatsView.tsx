import { useEffect, useState } from "react";
import type { CompletedSession, StatsSummary } from "@domain/index";
import type { PomobarApi } from "@shared/ipc";
import { sessionRange, shortDate, weekBars } from "../lib/view";
import { ChevronLeftIcon } from "../components/icons";

interface StatsViewProps {
  api: PomobarApi;
  stats: StatsSummary;
  onBack: () => void;
}

export function StatsView({ api, stats, onBack }: StatsViewProps) {
  const [sessions, setSessions] = useState<CompletedSession[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    setSessions(null);
    void api
      .sessions(8)
      .then((list) => {
        if (!cancelled) setSessions(list);
      })
      .catch((error: unknown) => {
        console.error("[pomobar] loading sessions failed", error);
        if (!cancelled) setSessions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [api, stats.totalSessions]);

  const bars = weekBars(stats);
  const focusSessions = (sessions ?? []).filter(
    (session) => session.phase === "focus",
  );
  const empty = stats.totalSessions === 0 && sessions !== null;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="drag flex h-12 shrink-0 items-center gap-1 pr-5 pl-[64px]">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to timer"
          className="no-drag flex h-8 w-8 items-center justify-center rounded-[8px] text-muted transition-colors duration-200 hover:bg-elevated hover:text-ink"
        >
          <ChevronLeftIcon />
        </button>
        <h1 className="text-[13px] font-semibold tracking-[-0.01em]">Statistics</h1>
      </header>

      <div className="scroll-area min-h-0 flex-1 overflow-y-auto px-5 pb-6">
        <section className="mt-2 grid grid-cols-2 gap-3">
          <div className="rounded-[14px] border border-line bg-elevated px-4 py-3">
            <div className="tabular text-[28px] leading-none font-light tracking-[-0.02em]">
              {stats.todayMinutes}
            </div>
            <div className="mt-1 text-[11px] text-muted">focus minutes today</div>
          </div>
          <div className="rounded-[14px] border border-line bg-elevated px-4 py-3">
            <div className="tabular text-[28px] leading-none font-light tracking-[-0.02em]">
              {stats.todaySessions}
            </div>
            <div className="mt-1 text-[11px] text-muted">sessions today</div>
          </div>
        </section>

        <p className="mt-3 text-[12px] text-muted">
          Current streak: {stats.streakDays}{" "}
          {stats.streakDays === 1 ? "day" : "days"}
        </p>

        {empty ? (
          <div className="mt-16 px-6 text-center text-[12px] leading-relaxed text-muted">
            No focus sessions yet. Start the timer and your streak begins.
          </div>
        ) : (
          <>
            <section
              aria-label="Last seven days"
              className="mt-5 rounded-[14px] border border-line bg-elevated px-3 pt-3 pb-2"
            >
              <div className="mt-1 flex h-[112px] items-end justify-between gap-1">
                {bars.map((bar) => (
                  <div
                    key={bar.date}
                    className="flex h-full flex-1 flex-col items-center justify-end"
                    role="img"
                    aria-label={`${bar.weekday}: ${bar.minutes} minutes`}
                  >
                    <div className="flex h-[88px] w-full flex-col items-center justify-end">
                      <span className="tabular mb-1 h-3 text-[10px] leading-none text-muted">
                        {bar.minutes > 0 ? bar.minutes : ""}
                      </span>
                      <div
                        className="w-[18px] rounded-t-[4px]"
                        style={{
                          height:
                            bar.minutes > 0
                              ? `${Math.max(6, Math.round(bar.percent * 0.7))}px`
                              : "3px",
                          backgroundColor:
                            bar.minutes > 0 ? "var(--accent)" : "var(--accent-bar)",
                          transition: "height 220ms ease",
                        }}
                      />
                    </div>
                    <span className="mt-1.5 h-3 text-[10px] leading-none text-faint">
                      {bar.label.slice(0, 3)}
                    </span>
                  </div>
                ))}
              </div>
            </section>

            <section aria-label="Recent sessions" className="mt-5">
              <h2 className="text-[11px] font-medium tracking-[0.1em] text-faint uppercase">
                Recent
              </h2>
              <div className="mt-1">
                {sessions === null ? (
                  <div className="space-y-2 pt-2">
                    {[0, 1, 2].map((row) => (
                      <div
                        key={row}
                        className="skeleton h-9 rounded-[8px] bg-elevated"
                      />
                    ))}
                  </div>
                ) : focusSessions.length === 0 ? (
                  <p className="pt-3 text-[11px] text-muted">
                    No completed sessions yet.
                  </p>
                ) : (
                  focusSessions.map((session) => (
                    <div
                      key={session.id}
                      className="flex items-center justify-between gap-3 border-b border-line py-2.5 last:border-b-0"
                    >
                      <div className="flex min-w-0 items-baseline gap-3">
                        <span className="tabular text-[12px] text-ink">
                          {sessionRange(session.startedAt, session.endedAt)}
                        </span>
                        <span className="text-[11px] text-muted">
                          {Math.max(1, Math.round(session.actualMs / 60_000))} min
                        </span>
                      </div>
                      <span className="shrink-0 text-[11px] text-faint">
                        {shortDate(session.endedAt)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

import { useEffect, useState } from "react";
import { getRemainingMs } from "@domain/index";
import type { TimerSnapshot } from "@domain/index";
import type { PomobarApi } from "@shared/ipc";
import { formatClock, phaseTitle } from "../lib/view";
import { CloseIcon, PauseIcon, PlayIcon } from "../components/icons";

interface MiniViewProps {
  api: PomobarApi;
  snapshot: TimerSnapshot;
  onToggle: () => void;
}

export function MiniView({ api, snapshot, onToggle }: MiniViewProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (snapshot.mode !== "running") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [snapshot.mode]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === "Escape") {
        event.preventDefault();
        api.window.closeMini();
      } else if (event.code === "Space" || event.key === " ") {
        event.preventDefault();
        onToggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [api, onToggle]);

  const running = snapshot.mode === "running";
  const remaining = getRemainingMs(snapshot, now);

  return (
    <div className="drag flex h-full w-full items-center gap-2 rounded-[14px] border border-line bg-elevated px-3">
      <div className="min-w-0 flex-1">
        <div
          role="timer"
          aria-live="off"
          className={`mini-time ${
            snapshot.mode === "paused" ? "text-muted" : "text-ink"
          }`}
        >
          {formatClock(remaining)}
        </div>
        <div className="mt-1 truncate text-[10px] tracking-[0.02em] text-muted">
          {phaseTitle(snapshot.phase)}
          {snapshot.mode === "paused" ? " · Paused" : ""}
        </div>
      </div>
      <div className="no-drag flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggle}
          aria-label={running ? "Pause timer" : "Start timer"}
          title={running ? "Pause (Space)" : "Start (Space)"}
          className="flex h-7 w-7 items-center justify-center rounded-[8px] bg-accent-soft text-accent-strong transition-colors duration-200 hover:bg-accent hover:text-on-accent"
        >
          {running ? <PauseIcon size={13} /> : <PlayIcon size={13} />}
        </button>
        <button
          type="button"
          onClick={() => api.window.closeMini()}
          aria-label="Close mini timer"
          title="Close (Esc)"
          className="flex h-6 w-6 items-center justify-center rounded-[6px] text-muted transition-colors duration-200 hover:bg-input hover:text-ink"
        >
          <CloseIcon />
        </button>
      </div>
    </div>
  );
}

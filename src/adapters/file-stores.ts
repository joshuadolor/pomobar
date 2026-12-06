import { appendFile, mkdir, readFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  DEFAULT_SETTINGS,
  sanitizeSettings,
} from "@domain/index";
import type {
  CompletedSession,
  Phase,
  Settings,
  TimerSnapshot,
} from "@domain/index";
import type {
  SessionLog,
  SettingsStore,
  TimerStateStore,
} from "@application/ports";
import { readJsonFile, writeJsonAtomic } from "./file-json";

const PHASES: readonly Phase[] = ["focus", "shortBreak", "longBreak"];
const MODES = ["idle", "running", "paused"] as const;

function isPhase(value: unknown): value is Phase {
  return typeof value === "string" && (PHASES as readonly string[]).includes(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

export function isTimerSnapshot(value: unknown): value is TimerSnapshot {
  if (typeof value !== "object" || value === null) return false;
  const raw = value as Record<string, unknown>;

  return (
    isPhase(raw["phase"]) &&
    (MODES as readonly string[]).includes(String(raw["mode"])) &&
    isFiniteNumber(raw["remainingMs"]) &&
    isFiniteNumber(raw["completedFocus"]) &&
    isFiniteNumber(raw["focusInCycle"]) &&
    isNullableNumber(raw["endsAt"]) &&
    isNullableNumber(raw["startedAt"]) &&
    isNullableNumber(raw["lastTickAt"])
  );
}

function isCompletedSession(value: unknown): value is CompletedSession {
  if (typeof value !== "object" || value === null) return false;
  const raw = value as Record<string, unknown>;

  return (
    typeof raw["id"] === "string" &&
    isPhase(raw["phase"]) &&
    isFiniteNumber(raw["startedAt"]) &&
    isFiniteNumber(raw["endedAt"]) &&
    isFiniteNumber(raw["plannedMs"]) &&
    isFiniteNumber(raw["actualMs"])
  );
}

export class FileSettingsStore implements SettingsStore {
  constructor(private readonly file: string) {}

  async load(): Promise<Settings> {
    try {
      return sanitizeSettings(await readJsonFile<unknown>(this.file));
    } catch {
      return DEFAULT_SETTINGS;
    }
  }

  async save(settings: Settings): Promise<void> {
    await writeJsonAtomic(this.file, settings);
  }
}

export class FileTimerStateStore implements TimerStateStore {
  constructor(private readonly file: string) {}

  async load(): Promise<TimerSnapshot | null> {
    const raw = await readJsonFile<unknown>(this.file);
    return isTimerSnapshot(raw) ? raw : null;
  }

  async save(state: TimerSnapshot): Promise<void> {
    await writeJsonAtomic(this.file, state);
  }
}

export class FileSessionLog implements SessionLog {
  constructor(private readonly file: string) {}

  async append(session: CompletedSession): Promise<void> {
    await mkdir(dirname(this.file), { recursive: true });
    await appendFile(this.file, `${JSON.stringify(session)}\n`, "utf8");
  }

  async all(): Promise<CompletedSession[]> {
    let raw: string;
    try {
      raw = await readFile(this.file, "utf8");
    } catch {
      return [];
    }

    const sessions: CompletedSession[] = [];
    for (const line of raw.split("\n")) {
      if (line.trim() === "") continue;
      try {
        const parsed: unknown = JSON.parse(line);
        if (isCompletedSession(parsed)) sessions.push(parsed);
      } catch {
        // Skip malformed lines.
      }
    }
    return sessions;
  }
}

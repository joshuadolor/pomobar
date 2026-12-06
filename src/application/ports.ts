import type {
  CompletedSession,
  Settings,
  TimerSnapshot,
  YouTubeLink,
} from "@domain/index";

export interface ClockPort {
  now(): number;
}

export interface TimerStateStore {
  load(): Promise<TimerSnapshot | null>;
  save(state: TimerSnapshot): Promise<void>;
}

export interface SettingsStore {
  load(): Promise<Settings>;
  save(settings: Settings): Promise<void>;
}

export interface SessionLog {
  append(session: CompletedSession): Promise<void>;
  all(): Promise<CompletedSession[]>;
}

export interface NotificationPort {
  notify(input: { title: string; body: string }): void;
}

export interface PlayerPort {
  play(link: YouTubeLink): Promise<void> | void;
  pause(): Promise<void> | void;
  stop(): Promise<void> | void;
}

export interface DndPort {
  enable(): Promise<void> | void;
  disable(): Promise<void> | void;
}

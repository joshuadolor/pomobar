import type { Durations } from "./types";

export interface Settings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakEvery: number;
  autoStartBreaks: boolean;
  autoStartFocus: boolean;
  soundEnabled: boolean;
  youtubeUrl: string;
  showTrayTime: boolean;
  launchAtLogin: boolean;
  dndShortcutName: string;
}

export const DEFAULT_SETTINGS: Settings = {
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakEvery: 4,
  autoStartBreaks: true,
  autoStartFocus: false,
  soundEnabled: true,
  youtubeUrl: "",
  showTrayTime: true,
  launchAtLogin: false,
  dndShortcutName: "",
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function asRecord(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null
    ? (input as Record<string, unknown>)
    : {};
}

function coerceNumber(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  let numeric: number;
  if (typeof value === "number") {
    numeric = value;
  } else if (typeof value === "string" && value.trim() !== "") {
    numeric = Number(value);
  } else {
    return fallback;
  }

  if (!Number.isFinite(numeric)) return fallback;
  return Math.round(clamp(numeric, min, max));
}

function coerceBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function coerceString(value: unknown, fallback: string): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value).trim();
  }
  return fallback;
}

export function toDurations(s: Settings): Durations {
  return {
    focusMs: Math.round(clamp(s.focusMinutes, 1, 180) * 60_000),
    shortBreakMs: Math.round(clamp(s.shortBreakMinutes, 1, 60) * 60_000),
    longBreakMs: Math.round(clamp(s.longBreakMinutes, 1, 120) * 60_000),
    longBreakEvery: Math.round(clamp(s.longBreakEvery, 1, 12)),
  };
}

export function sanitizeSettings(input: unknown): Settings {
  const raw = asRecord(input);

  return {
    focusMinutes: coerceNumber(raw["focusMinutes"], DEFAULT_SETTINGS.focusMinutes, 1, 180),
    shortBreakMinutes: coerceNumber(
      raw["shortBreakMinutes"],
      DEFAULT_SETTINGS.shortBreakMinutes,
      1,
      60,
    ),
    longBreakMinutes: coerceNumber(
      raw["longBreakMinutes"],
      DEFAULT_SETTINGS.longBreakMinutes,
      1,
      120,
    ),
    longBreakEvery: coerceNumber(raw["longBreakEvery"], DEFAULT_SETTINGS.longBreakEvery, 1, 12),
    autoStartBreaks: coerceBoolean(
      raw["autoStartBreaks"],
      DEFAULT_SETTINGS.autoStartBreaks,
    ),
    autoStartFocus: coerceBoolean(raw["autoStartFocus"], DEFAULT_SETTINGS.autoStartFocus),
    soundEnabled: coerceBoolean(raw["soundEnabled"], DEFAULT_SETTINGS.soundEnabled),
    youtubeUrl: coerceString(raw["youtubeUrl"], DEFAULT_SETTINGS.youtubeUrl),
    showTrayTime: coerceBoolean(raw["showTrayTime"], DEFAULT_SETTINGS.showTrayTime),
    launchAtLogin: coerceBoolean(raw["launchAtLogin"], DEFAULT_SETTINGS.launchAtLogin),
    dndShortcutName: coerceString(
      raw["dndShortcutName"],
      DEFAULT_SETTINGS.dndShortcutName,
    ),
  };
}

export function withDurations(settings: Settings, durations: Durations): Settings {
  return {
    ...settings,
    focusMinutes: Math.round(durations.focusMs / 60_000),
    shortBreakMinutes: Math.round(durations.shortBreakMs / 60_000),
    longBreakMinutes: Math.round(durations.longBreakMs / 60_000),
    longBreakEvery: durations.longBreakEvery,
  };
}

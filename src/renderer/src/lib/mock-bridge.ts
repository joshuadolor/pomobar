import {
  DEFAULT_SETTINGS,
  YOUTUBE_URL_EXAMPLE,
  localDateKey,
  sanitizeSettings,
} from "@domain/index";
import type {
  CompletedSession,
  Phase,
  Settings,
  StatsSummary,
  TimerSnapshot,
} from "@domain/index";
import type {
  Bootstrap,
  PlayerStatus,
  PomobarApi,
  Route,
} from "@shared/ipc";

type Shot =
  | "empty"
  | "idle"
  | "running"
  | "paused"
  | "break"
  | "stats"
  | "settings"
  | "error"
  | "mini";

function readShot(): Shot {
  const value = new URLSearchParams(window.location.search).get("shot");
  switch (value) {
    case "empty":
    case "idle":
    case "running":
    case "paused":
    case "break":
    case "stats":
    case "settings":
    case "error":
    case "mini":
      return value;
    default:
      return "running";
  }
}

const FOCUS_MS = 25 * 60_000;
const SHORT_MS = 5 * 60_000;

function snapshot(partial: Partial<TimerSnapshot> = {}): TimerSnapshot {
  return {
    phase: "focus",
    mode: "idle",
    endsAt: null,
    remainingMs: FOCUS_MS,
    completedFocus: 0,
    focusInCycle: 0,
    startedAt: null,
    lastTickAt: Date.now(),
    ...partial,
  };
}

function runningSnapshot(
  phase: Phase,
  remainingMs: number,
  extra: Partial<TimerSnapshot> = {},
): TimerSnapshot {
  const now = Date.now();
  return snapshot({
    phase,
    mode: "running",
    endsAt: now + remainingMs,
    remainingMs,
    startedAt: now - (FOCUS_MS - remainingMs),
    ...extra,
  });
}

function daysAgoKey(offset: number): string {
  const d = new Date();
  return localDateKey(
    new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset).getTime(),
  );
}

function buildStats(
  minutes: number[],
  todaySessions: number,
  todayMinutes: number,
  streakDays: number,
): StatsSummary {
  return {
    todaySessions,
    todayMinutes,
    last7Days: minutes.map((value, index) => ({
      date: daysAgoKey(6 - index),
      focusMinutes: value,
      sessions: value === 0 ? 0 : Math.max(1, Math.round(value / 25)),
    })),
    streakDays,
    totalSessions: 23,
    totalMinutes: 575,
  };
}

const EMPTY_STATS: StatsSummary = {
  todaySessions: 0,
  todayMinutes: 0,
  last7Days: Array.from({ length: 7 }, (_, index) => ({
    date: daysAgoKey(6 - index),
    focusMinutes: 0,
    sessions: 0,
  })),
  streakDays: 0,
  totalSessions: 0,
  totalMinutes: 0,
};

function session(
  offsetDays: number,
  startHour: number,
  minutes: number,
): CompletedSession {
  const d = new Date();
  const startedAt = new Date(
    d.getFullYear(),
    d.getMonth(),
    d.getDate() - offsetDays,
    startHour,
    0,
  ).getTime();
  const endedAt = startedAt + minutes * 60_000;
  return {
    id: `focus-${endedAt}`,
    phase: "focus",
    startedAt,
    endedAt,
    plannedMs: minutes * 60_000,
    actualMs: minutes * 60_000,
  };
}

function recentSessions(): CompletedSession[] {
  return [
    session(0, 14, 50),
    session(0, 11, 25),
    session(0, 9, 25),
    session(1, 16, 25),
    session(1, 15, 50),
    session(2, 10, 25),
    session(4, 13, 50),
    session(5, 9, 25),
  ];
}

interface MockOptions {
  bootstrap: Bootstrap;
  sessions: CompletedSession[];
}

function defaultSettings(overrides: Partial<Settings> = {}): Settings {
  return sanitizeSettings({ ...DEFAULT_SETTINGS, ...overrides });
}

function buildBootstrap(shot: Shot): MockOptions {
  const baseSettings = defaultSettings({ youtubeUrl: YOUTUBE_URL_EXAMPLE });

  switch (shot) {
    case "empty":
      return {
        bootstrap: {
          snapshot: snapshot(),
          settings: defaultSettings(),
          stats: EMPTY_STATS,
          version: "0.2.0",
          platform: "darwin",
          isMac: true,
          shortcuts: { toggle: "Alt+CommandOrControl+P" },
          firstRun: false,
        },
        sessions: [],
      };
    case "idle":
      return {
        bootstrap: {
          snapshot: snapshot(),
          settings: defaultSettings(),
          stats: EMPTY_STATS,
          version: "0.2.0",
          platform: "darwin",
          isMac: true,
          shortcuts: { toggle: "Alt+CommandOrControl+P" },
          firstRun: false,
        },
        sessions: [],
      };
    case "paused":
      return {
        bootstrap: {
          snapshot: snapshot({
            mode: "paused",
            remainingMs: 12 * 60_000 + 7_000,
            startedAt: Date.now() - 13 * 60_000,
            focusInCycle: 1,
            completedFocus: 5,
          }),
          settings: baseSettings,
          stats: buildStats([50, 0, 75, 25, 100, 50, 75], 3, 75, 4),
          version: "0.2.0",
          platform: "darwin",
          isMac: true,
          shortcuts: { toggle: "Alt+CommandOrControl+P" },
          firstRun: false,
        },
        sessions: recentSessions(),
      };
    case "break":
      return {
        bootstrap: {
          snapshot: runningSnapshot("shortBreak", 4 * 60_000 + 31_000, {
            focusInCycle: 1,
            completedFocus: 6,
          }),
          settings: baseSettings,
          stats: buildStats([50, 0, 75, 25, 100, 50, 75], 3, 75, 4),
          version: "0.2.0",
          platform: "darwin",
          isMac: true,
          shortcuts: { toggle: "Alt+CommandOrControl+P" },
          firstRun: false,
        },
        sessions: recentSessions(),
      };
    case "stats":
      return {
        bootstrap: {
          snapshot: snapshot({ focusInCycle: 2, completedFocus: 14 }),
          settings: baseSettings,
          stats: buildStats([50, 75, 0, 100, 25, 50, 75], 3, 75, 4),
          version: "0.2.0",
          platform: "darwin",
          isMac: true,
          shortcuts: { toggle: "Alt+CommandOrControl+P" },
          firstRun: false,
        },
        sessions: recentSessions(),
      };
    case "settings":
      return {
        bootstrap: {
          snapshot: snapshot(),
          settings: defaultSettings({
            youtubeUrl: YOUTUBE_URL_EXAMPLE,
            dndShortcutName: "Focus Mode",
            launchAtLogin: true,
            focusMinutes: 50,
            shortBreakMinutes: 10,
            longBreakMinutes: 20,
            soundEnabled: true,
          }),
          stats: buildStats([50, 0, 75, 25, 100, 50, 75], 3, 75, 4),
          version: "0.2.0",
          platform: "darwin",
          isMac: true,
          shortcuts: { toggle: "Alt+CommandOrControl+P" },
          firstRun: false,
        },
        sessions: recentSessions(),
      };
    case "error":
      return {
        bootstrap: {
          snapshot: snapshot(),
          settings: defaultSettings({
            youtubeUrl: "https://vimeo.com/492183106",
          }),
          stats: buildStats([0, 0, 50, 0, 0, 0, 75], 3, 75, 1),
          version: "0.2.0",
          platform: "darwin",
          isMac: true,
          shortcuts: { toggle: "Alt+CommandOrControl+P" },
          firstRun: false,
        },
        sessions: recentSessions().slice(0, 3),
      };
    case "running":
    case "mini":
      return {
        bootstrap: {
          snapshot: runningSnapshot("focus", 18 * 60_000 + 42_000, {
            focusInCycle: 1,
            completedFocus: 5,
          }),
          settings: baseSettings,
          stats: buildStats([50, 0, 75, 25, 100, 50, 75], 3, 75, 4),
          version: "0.2.0",
          platform: "darwin",
          isMac: true,
          shortcuts: { toggle: "Alt+CommandOrControl+P" },
          firstRun: false,
        },
        sessions: recentSessions(),
      };
  }
}

type Listener<T> = (value: T) => void;

function emitter<T>() {
  const listeners = new Set<Listener<T>>();
  return {
    subscribe(cb: Listener<T>): () => void {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    emit(value: T): void {
      for (const listener of listeners) listener(value);
    },
  };
}

/**
 * Browser-only fake bridge so the renderer can be developed and screenshotted
 * without Electron. Only imported behind import.meta.env.DEV.
 */
export function createMockApi(): PomobarApi {
  const params = new URLSearchParams(window.location.search);
  const theme = params.get("theme");
  if (theme === "dark" || theme === "light") {
    document.documentElement.dataset.theme = theme;
  }

  const shot = readShot();
  const { bootstrap, sessions } = buildBootstrap(shot);

  let snapshotState = bootstrap.snapshot;
  let settings = bootstrap.settings;
  let miniVisible = shot === "mini";

  if (shot === "mini") {
    window.location.hash = "#/mini";
  }

  const timerEvents = emitter<TimerSnapshot>();
  const settingsEvents = emitter<Settings>();
  const navigateEvents = emitter<Route>();
  const statusEvents = emitter<PlayerStatus>();
  const miniEvents = emitter<boolean>();
  const statsEvents = emitter<StatsSummary>();

  let mockStatus: PlayerStatus =
    bootstrap.settings.youtubeUrl.trim() === ""
      ? "idle"
      : bootstrap.snapshot.mode === "running"
        ? "playing"
        : "paused";

  const setStatus = (status: PlayerStatus): void => {
    mockStatus = status;
    statusEvents.emit(status);
  };

  const setSnapshot = (next: TimerSnapshot): void => {
    snapshotState = next;
    timerEvents.emit(next);
  };

  const startTimer = (): TimerSnapshot => {
    if (snapshotState.mode === "running") return snapshotState;
    const next = snapshot({
      ...snapshotState,
      mode: "running",
      endsAt: Date.now() + Math.max(1000, snapshotState.remainingMs),
      startedAt: snapshotState.startedAt ?? Date.now(),
      lastTickAt: Date.now(),
    });
    setSnapshot(next);
    setStatus(settings.youtubeUrl.trim() === "" ? "idle" : "playing");
    return next;
  };

  const pauseTimer = (): TimerSnapshot => {
    if (snapshotState.mode !== "running" || snapshotState.endsAt === null) {
      return snapshotState;
    }
    const next = snapshot({
      ...snapshotState,
      mode: "paused",
      remainingMs: Math.max(0, snapshotState.endsAt - Date.now()),
      endsAt: null,
    });
    setSnapshot(next);
    setStatus(settings.youtubeUrl.trim() === "" ? "idle" : "paused");
    return next;
  };

  const finishRunningPhase = (): void => {
    if (snapshotState.phase === "focus") {
      const endedAt = snapshotState.endsAt ?? Date.now();
      sessions.unshift({
        id: `focus-${endedAt}`,
        phase: "focus",
        startedAt: snapshotState.startedAt ?? endedAt - FOCUS_MS,
        endedAt,
        plannedMs: FOCUS_MS,
        actualMs: FOCUS_MS,
      });
      const focusInCycle = (snapshotState.focusInCycle + 1) % 4;
      const toLongBreak = snapshotState.focusInCycle + 1 >= 4;
      setSnapshot(
        snapshot({
          ...snapshotState,
          phase: toLongBreak ? "longBreak" : "shortBreak",
          mode: "idle",
          endsAt: null,
          remainingMs: toLongBreak ? 15 * 60_000 : SHORT_MS,
          completedFocus: snapshotState.completedFocus + 1,
          focusInCycle: focusInCycle === 0 ? 0 : focusInCycle,
          startedAt: null,
        }),
      );
      statsEvents.emit(bootstrap.stats);
    } else {
      setSnapshot(
        snapshot({
          ...snapshotState,
          phase: "focus",
          mode: "idle",
          endsAt: null,
          remainingMs: FOCUS_MS,
          startedAt: null,
        }),
      );
    }
  };

  window.setInterval(() => {
    if (snapshotState.mode !== "running" || snapshotState.endsAt === null) return;
    const remaining = snapshotState.endsAt - Date.now();
    if (remaining <= 0) {
      finishRunningPhase();
      return;
    }
    setSnapshot({ ...snapshotState, remainingMs: remaining });
  }, 1000);

  const api: PomobarApi = {
    bootstrap: () => Promise.resolve(bootstrap),
    timer: {
      toggle: () =>
        Promise.resolve(
          snapshotState.mode === "running" ? pauseTimer() : startTimer(),
        ),
      start: () => Promise.resolve(startTimer()),
      pause: () => Promise.resolve(pauseTimer()),
      skip: () => {
        const focusInCycle =
          snapshotState.phase === "focus"
            ? snapshotState.focusInCycle + 1
            : snapshotState.focusInCycle;
        const toLongBreak = snapshotState.phase === "focus" && focusInCycle >= 4;
        const phase: Phase =
          snapshotState.phase === "focus"
            ? toLongBreak
              ? "longBreak"
              : "shortBreak"
            : "focus";
        const next = snapshot({
          ...snapshotState,
          phase,
          mode: "idle",
          endsAt: null,
          remainingMs: phase === "focus" ? FOCUS_MS : SHORT_MS,
          focusInCycle: phase === "longBreak" ? 0 : focusInCycle,
          startedAt: null,
        });
        setSnapshot(next);
        return Promise.resolve(next);
      },
      reset: () => {
        const next = snapshot({
          ...snapshotState,
          phase: "focus",
          mode: "idle",
          endsAt: null,
          remainingMs: FOCUS_MS,
          startedAt: null,
          lastTickAt: null,
        });
        setSnapshot(next);
        return Promise.resolve(next);
      },
      state: () => Promise.resolve(snapshotState),
    },
    settings: {
      update: (patch) => {
        settings = sanitizeSettings({ ...settings, ...patch });
        settingsEvents.emit(settings);
        return Promise.resolve(settings);
      },
    },
    stats: () => Promise.resolve(bootstrap.stats),
    sessions: (limit) => Promise.resolve(sessions.slice(0, limit ?? 8)),
    player: {
      setBounds: () => undefined,
      setVisible: () => undefined,
    },
    dnd: { test: () => Promise.resolve(true) },
    youtube: {
      meta: () =>
        Promise.resolve({
          title: "lofi hip hop radio 📚 — beats to relax/study to",
          channel: "Lofi Girl",
        }),
    },
    window: {
      hide: () => undefined,
      show: () => undefined,
      setExpanded: () => undefined,
      toggleMini: () => {
        miniVisible = !miniVisible;
        miniEvents.emit(miniVisible);
        return Promise.resolve(miniVisible);
      },
      closeMini: () => {
        miniVisible = false;
        miniEvents.emit(false);
      },
      openExternal: () => undefined,
      quit: () => undefined,
    },
    on: {
      timerState: (cb) => timerEvents.subscribe(cb),
      settings: (cb) => settingsEvents.subscribe(cb),
      navigate: (cb) => navigateEvents.subscribe(cb),
      status: (cb) => {
        const unsubscribe = statusEvents.subscribe(cb);
        cb(mockStatus);
        return unsubscribe;
      },
      miniVisibility: (cb) => miniEvents.subscribe(cb),
      stats: (cb) => statsEvents.subscribe(cb),
    },
    platform: "darwin",
    isMac: true,
  };

  return api;
}

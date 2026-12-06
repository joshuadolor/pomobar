import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@domain/settings";
import { toDurations } from "@domain/settings";
import type {
  CompletedSession,
  Settings,
  TimerSnapshot,
  YouTubeLink,
} from "@domain/index";
import { TimerService } from "@application/timer-service";
import type {
  ClockPort,
  NotificationPort,
  PlayerPort,
} from "@application/ports";

const VALID_URL = "https://www.youtube.com/watch?v=jfKfPfyJRdk";
const VALID_ID = "jfKfPfyJRdk";
const OTHER_URL = "https://youtu.be/dQw4w9WgXcQ";
const OTHER_ID = "dQw4w9WgXcQ";
const MINUTE = 60_000;

class FakeClock implements ClockPort {
  constructor(public nowMs = 1_000_000) {}
  now(): number {
    return this.nowMs;
  }
  advance(ms: number): void {
    this.nowMs += ms;
  }
}

interface Harness {
  service: TimerService;
  clock: FakeClock;
  stateStore: {
    current: TimerSnapshot | null;
    saved: TimerSnapshot[];
    load(): Promise<TimerSnapshot | null>;
    save(state: TimerSnapshot): Promise<void>;
  };
  settingsStore: {
    current: Settings;
    saved: Settings[];
    load(): Promise<Settings>;
    save(settings: Settings): Promise<void>;
  };
  sessions: {
    items: CompletedSession[];
    append(session: CompletedSession): Promise<void>;
    all(): Promise<CompletedSession[]>;
  };
  notifications: Array<{ title: string; body: string }>;
  playerCalls: string[];
  dndCalls: Array<"enable" | "disable">;
  changes: TimerSnapshot[];
  completed: CompletedSession[];
  logs: string[];
}

interface HarnessOptions {
  settings?: Partial<Settings>;
  state?: TimerSnapshot | null;
  stateLoad?: () => Promise<TimerSnapshot | null>;
  player?: Partial<PlayerPort>;
}

function makeHarness(options: HarnessOptions = {}): Harness {
  const clock = new FakeClock();
  const settings: Settings = { ...DEFAULT_SETTINGS, ...options.settings };

  const stateLoad = options.stateLoad;
  const stateStore: Harness["stateStore"] = {
    current: options.state ?? null,
    saved: [],
    async load() {
      if (stateLoad !== undefined) return stateLoad();
      return stateStore.current;
    },
    async save(state) {
      stateStore.current = state;
      stateStore.saved.push(state);
    },
  };

  const settingsStore: Harness["settingsStore"] = {
    current: settings,
    saved: [],
    async load() {
      return settingsStore.current;
    },
    async save(next) {
      settingsStore.current = next;
      settingsStore.saved.push(next);
    },
  };

  const sessions: Harness["sessions"] = {
    items: [],
    async append(session) {
      sessions.items.push(session);
    },
    async all() {
      return [...sessions.items];
    },
  };

  const notifications: Harness["notifications"] = [];
  const notifier: NotificationPort = {
    notify(input) {
      notifications.push(input);
    },
  };

  const playerCalls: string[] = [];
  const basePlayer: PlayerPort = {
    play(link: YouTubeLink) {
      playerCalls.push(`play:${link.videoId}`);
    },
    pause() {
      playerCalls.push("pause");
    },
    stop() {
      playerCalls.push("stop");
    },
  };
  const player: PlayerPort = { ...basePlayer, ...options.player };

  const dndCalls: Array<"enable" | "disable"> = [];
  const dnd = {
    enable() {
      dndCalls.push("enable");
    },
    disable() {
      dndCalls.push("disable");
    },
  };

  const changes: TimerSnapshot[] = [];
  const completed: CompletedSession[] = [];
  const logs: string[] = [];

  const service = new TimerService({
    clock,
    stateStore,
    settingsStore,
    sessions,
    notifier,
    player,
    dnd,
    onChange: (state) => changes.push(state),
    onCompleted: (session) => completed.push(session),
    log: (message) => logs.push(message),
  });

  return {
    service,
    clock,
    stateStore,
    settingsStore,
    sessions,
    notifications,
    playerCalls,
    dndCalls,
    changes,
    completed,
    logs,
  };
}

function runningFocus(now: number, overrides: Partial<TimerSnapshot> = {}): TimerSnapshot {
  return {
    phase: "focus",
    mode: "running",
    endsAt: now + 25 * MINUTE,
    remainingMs: 25 * MINUTE,
    completedFocus: 0,
    focusInCycle: 0,
    startedAt: now,
    lastTickAt: null,
    ...overrides,
  };
}

describe("TimerService.hydrate", () => {
  it("creates an idle focus state from settings when nothing is persisted", async () => {
    const h = makeHarness({ settings: { focusMinutes: 30 } });
    await h.service.hydrate();

    const snap = h.service.snapshot();
    expect(snap.phase).toBe("focus");
    expect(snap.mode).toBe("idle");
    expect(snap.remainingMs).toBe(30 * MINUTE);
    expect(h.changes).toHaveLength(1);
  });

  it("keeps a running focus session whose end is in the future", async () => {
    const h = makeHarness({ settings: { youtubeUrl: VALID_URL } });
    const state = runningFocus(h.clock.nowMs);
    h.stateStore.current = state;

    await h.service.hydrate();

    expect(h.service.snapshot()).toEqual(state);
    expect(h.changes).toHaveLength(1);
    expect(h.playerCalls).toContain(`play:${VALID_ID}`);
    expect(h.dndCalls).toContain("enable");
  });

  it("completes an expired running focus at endsAt and stays idle", async () => {
    const h = makeHarness();
    const endsAt = h.clock.nowMs - 5_000;
    h.stateStore.current = runningFocus(0, {
      endsAt,
      startedAt: endsAt - 25 * MINUTE,
      focusInCycle: 1,
      completedFocus: 2,
    });

    await h.service.hydrate();

    expect(h.sessions.items).toHaveLength(1);
    const logged = h.sessions.items[0];
    expect(logged?.phase).toBe("focus");
    expect(logged?.endedAt).toBe(endsAt);
    expect(h.notifications[0]?.title).toBe("Focus session complete");

    const snap = h.service.snapshot();
    expect(snap.phase).toBe("shortBreak");
    expect(snap.mode).toBe("idle");
    expect(snap.completedFocus).toBe(3);
    expect(snap.focusInCycle).toBe(2);
    expect(h.stateStore.saved.length).toBeGreaterThan(0);
  });

  it("completes an expired break without logging a session", async () => {
    const h = makeHarness();
    const endsAt = h.clock.nowMs - 5_000;
    h.stateStore.current = {
      phase: "shortBreak",
      mode: "running",
      endsAt,
      remainingMs: 0,
      completedFocus: 1,
      focusInCycle: 1,
      startedAt: endsAt - 5 * MINUTE,
      lastTickAt: null,
    };

    await h.service.hydrate();

    expect(h.sessions.items).toHaveLength(0);
    expect(h.notifications[0]?.title).toBe("Break finished");
    const snap = h.service.snapshot();
    expect(snap.phase).toBe("focus");
    expect(snap.mode).toBe("idle");
  });

  it("falls back to a fresh state when loading throws", async () => {
    const h = makeHarness({
      stateLoad: async () => {
        throw new Error("disk on fire");
      },
    });

    await expect(h.service.hydrate()).resolves.toBeUndefined();
    const snap = h.service.snapshot();
    expect(snap.phase).toBe("focus");
    expect(snap.mode).toBe("idle");
    expect(h.logs.some((line) => line.includes("state load failed"))).toBe(true);
  });
});

describe("TimerService start/pause/toggle", () => {
  it("start on focus enables DND and plays the configured link", async () => {
    const h = makeHarness({ settings: { youtubeUrl: VALID_URL } });
    await h.service.hydrate();
    await h.service.start();

    expect(h.service.snapshot().mode).toBe("running");
    expect(h.dndCalls).toContain("enable");
    expect(h.playerCalls).toContain(`play:${VALID_ID}`);
  });

  it("does not play anything when the link is invalid", async () => {
    const h = makeHarness({ settings: { youtubeUrl: "not a youtube link" } });
    await h.service.hydrate();
    await h.service.start();

    expect(h.playerCalls.some((call) => call.startsWith("play:"))).toBe(false);
  });

  it("pause stops DND and playback, and start resumes the same boundary", async () => {
    const h = makeHarness({ settings: { youtubeUrl: VALID_URL } });
    await h.service.hydrate();
    const startAt = h.clock.nowMs;

    await h.service.start();
    const endsAt = h.service.snapshot().endsAt;
    expect(endsAt).toBe(startAt + 25 * MINUTE);

    h.clock.advance(5 * MINUTE);
    await h.service.pause();
    expect(h.service.snapshot().mode).toBe("paused");
    expect(h.service.snapshot().remainingMs).toBe(20 * MINUTE);
    expect(h.playerCalls).toContain("pause");
    expect(h.dndCalls).toContain("disable");

    await h.service.start();
    expect(h.service.snapshot().endsAt).toBe(endsAt);
  });

  it("toggle flips between running and paused", async () => {
    const h = makeHarness();
    await h.service.hydrate();

    await h.service.toggle();
    expect(h.service.snapshot().mode).toBe("running");
    await h.service.toggle();
    expect(h.service.snapshot().mode).toBe("paused");
    await h.service.toggle();
    expect(h.service.snapshot().mode).toBe("running");
  });
});

describe("TimerService.tick", () => {
  it("does nothing before expiry and does not save", async () => {
    const h = makeHarness();
    await h.service.hydrate();
    await h.service.start();
    const savesBefore = h.stateStore.saved.length;

    h.clock.advance(1_000);
    await h.service.tick();

    expect(h.stateStore.saved).toHaveLength(savesBefore);
    expect(h.sessions.items).toHaveLength(0);
    expect(h.notifications).toHaveLength(0);
  });

  it("completes focus, logs, notifies and auto-starts the break", async () => {
    const h = makeHarness({ settings: { autoStartBreaks: true } });
    await h.service.hydrate();
    await h.service.start();
    const endsAt = h.service.snapshot().endsAt ?? 0;

    h.playerCalls.length = 0;
    h.dndCalls.length = 0;
    h.clock.nowMs = endsAt;
    await h.service.tick();

    expect(h.sessions.items).toHaveLength(1);
    expect(h.notifications[0]?.title).toBe("Focus session complete");
    expect(h.notifications[0]?.body).toContain("25 min of focus");
    expect(h.completed).toHaveLength(1);

    const snap = h.service.snapshot();
    expect(snap.phase).toBe("shortBreak");
    expect(snap.mode).toBe("running");
    expect(h.playerCalls).toContain("pause");
    expect(h.dndCalls).toContain("disable");
  });

  it("leaves the break idle when autoStartBreaks is false", async () => {
    const h = makeHarness({ settings: { autoStartBreaks: false } });
    await h.service.hydrate();
    await h.service.start();
    h.clock.nowMs = h.service.snapshot().endsAt ?? 0;

    await h.service.tick();

    const snap = h.service.snapshot();
    expect(snap.phase).toBe("shortBreak");
    expect(snap.mode).toBe("idle");
    expect(snap.remainingMs).toBe(5 * MINUTE);
  });

  it("starts focus after a break only when autoStartFocus is true", async () => {
    for (const autoStartFocus of [false, true]) {
      const h = makeHarness({
        settings: { autoStartFocus, youtubeUrl: VALID_URL },
      });
      const now = h.clock.nowMs;
      h.stateStore.current = {
        phase: "shortBreak",
        mode: "running",
        endsAt: now + 1_000,
        remainingMs: 1_000,
        completedFocus: 1,
        focusInCycle: 1,
        startedAt: now,
        lastTickAt: null,
      };
      await h.service.hydrate();
      h.playerCalls.length = 0;
      h.dndCalls.length = 0;
      h.clock.nowMs = now + 1_000;
      await h.service.tick();

      const snap = h.service.snapshot();
      expect(snap.phase).toBe("focus");
      expect(h.notifications[0]?.title).toBe("Break finished");
      if (autoStartFocus) {
        expect(snap.mode).toBe("running");
        expect(h.playerCalls).toContain(`play:${VALID_ID}`);
        expect(h.dndCalls).toContain("enable");
      } else {
        expect(snap.mode).toBe("idle");
        expect(h.playerCalls).not.toContain(`play:${VALID_ID}`);
      }
    }
  });

  it("moves the 4th focus into a long break and resets the cycle", async () => {
    const h = makeHarness({ settings: { autoStartBreaks: true } });
    const now = h.clock.nowMs;
    h.stateStore.current = runningFocus(0, {
      endsAt: now,
      startedAt: now - 25 * MINUTE,
      focusInCycle: 3,
      completedFocus: 3,
    });
    await h.service.hydrate();

    expect(h.service.snapshot().phase).toBe("longBreak");
    expect(h.service.snapshot().focusInCycle).toBe(0);
    expect(h.service.snapshot().completedFocus).toBe(4);

    // Finish the (idle) long break, then run and finish the next focus.
    await h.service.start();
    h.clock.nowMs = h.service.snapshot().endsAt ?? 0;
    await h.service.tick();
    expect(h.service.snapshot().phase).toBe("focus");

    await h.service.start();
    h.clock.nowMs = h.service.snapshot().endsAt ?? 0;
    await h.service.tick();

    expect(h.service.snapshot().focusInCycle).toBe(1);
    expect(h.service.snapshot().completedFocus).toBe(5);
  });
});

describe("TimerService skip/reset", () => {
  it("skip from a running focus advances without logging and pauses playback", async () => {
    const h = makeHarness({ settings: { youtubeUrl: VALID_URL } });
    await h.service.hydrate();
    await h.service.start();
    h.playerCalls.length = 0;
    h.dndCalls.length = 0;

    await h.service.skip();

    expect(h.sessions.items).toHaveLength(0);
    const snap = h.service.snapshot();
    expect(snap.phase).toBe("shortBreak");
    expect(snap.mode).toBe("idle");
    expect(h.playerCalls).toContain("pause");
    expect(h.dndCalls).toContain("disable");
  });

  it("reset returns to a full idle focus and stops playback", async () => {
    const h = makeHarness({ settings: { youtubeUrl: VALID_URL } });
    await h.service.hydrate();
    await h.service.start();
    h.playerCalls.length = 0;
    h.dndCalls.length = 0;

    await h.service.reset();

    const snap = h.service.snapshot();
    expect(snap.phase).toBe("focus");
    expect(snap.mode).toBe("idle");
    expect(snap.remainingMs).toBe(25 * MINUTE);
    expect(h.playerCalls).toContain("stop");
    expect(h.dndCalls).toContain("disable");
  });
});

describe("TimerService.updateSettings", () => {
  it("updates an idle focus duration to the new full length", async () => {
    const h = makeHarness();
    await h.service.hydrate();

    await h.service.updateSettings({
      ...h.service.currentSettings(),
      focusMinutes: 40,
    });

    expect(h.service.snapshot().remainingMs).toBe(40 * MINUTE);
    expect(h.settingsStore.current.focusMinutes).toBe(40);
  });

  it("restarts playback when the YouTube URL changes during focus, and stops when blanked", async () => {
    const h = makeHarness({ settings: { youtubeUrl: VALID_URL } });
    await h.service.hydrate();
    await h.service.start();
    h.playerCalls.length = 0;

    await h.service.updateSettings({
      ...h.service.currentSettings(),
      youtubeUrl: OTHER_URL,
    });
    expect(h.playerCalls).toEqual(["stop", `play:${OTHER_ID}`]);

    h.playerCalls.length = 0;
    await h.service.updateSettings({
      ...h.service.currentSettings(),
      youtubeUrl: "",
    });
    expect(h.playerCalls).toEqual(["stop"]);
  });

  it("clamps the remaining time of a paused focus to the new duration", async () => {
    const h = makeHarness();
    await h.service.hydrate();
    await h.service.start();
    h.clock.advance(5 * MINUTE);
    await h.service.pause();
    expect(h.service.snapshot().remainingMs).toBe(20 * MINUTE);

    await h.service.updateSettings({
      ...h.service.currentSettings(),
      focusMinutes: 10,
    });

    expect(h.service.snapshot().remainingMs).toBe(10 * MINUTE);
    expect(h.service.snapshot().mode).toBe("paused");
  });
});

describe("TimerService side-effect failures", () => {
  it("never rejects pause or tick when player.pause rejects", async () => {
    const h = makeHarness({
      player: {
        pause: () => Promise.reject(new Error("no audio")),
      },
    });
    await h.service.hydrate();
    await h.service.start();

    await expect(h.service.pause()).resolves.toBeUndefined();
    await h.service.start();
    h.clock.nowMs = h.service.snapshot().endsAt ?? 0;
    await expect(h.service.tick()).resolves.toBeUndefined();
  });

  it("never rejects reset when player.stop throws synchronously", async () => {
    const h = makeHarness({
      player: {
        stop: () => {
          throw new Error("boom");
        },
      },
    });
    await h.service.hydrate();
    await h.service.start();

    await expect(h.service.reset()).resolves.toBeUndefined();
    expect(h.logs.some((line) => line.includes("player.stop failed"))).toBe(true);
  });
});

describe("TimerService DND tracking", () => {
  it("enables DND exactly once for repeated starts and resumes", async () => {
    const h = makeHarness();
    await h.service.hydrate();

    await h.service.start();
    await h.service.start();
    await h.service.start();

    const enables = (): number =>
      h.dndCalls.filter((call) => call === "enable").length;
    expect(enables()).toBe(1);

    await h.service.pause();
    expect(h.dndCalls.filter((call) => call === "disable")).toHaveLength(1);

    await h.service.start();
    expect(enables()).toBe(2);
  });

  it("never disables DND on reset when it was never enabled", async () => {
    const h = makeHarness();
    await h.service.hydrate();

    await h.service.reset();

    expect(h.dndCalls).toEqual([]);
  });

  it("enables once and disables once across a full focus to break flow", async () => {
    const h = makeHarness({ settings: { autoStartBreaks: true } });
    await h.service.hydrate();
    await h.service.start();
    h.clock.nowMs = h.service.snapshot().endsAt ?? 0;

    await h.service.tick();

    expect(h.service.snapshot().phase).toBe("shortBreak");
    expect(h.dndCalls.filter((call) => call === "enable")).toHaveLength(1);
    expect(h.dndCalls.filter((call) => call === "disable")).toHaveLength(1);
  });

  it("shutdown leaves DND alone while idle and clears it during focus", async () => {
    const idle = makeHarness();
    await idle.service.hydrate();
    idle.service.shutdown();
    expect(idle.dndCalls).toEqual([]);
    expect(idle.playerCalls).toContain("stop");

    const running = makeHarness();
    await running.service.hydrate();
    await running.service.start();
    running.playerCalls.length = 0;
    running.service.shutdown();

    expect(running.dndCalls.filter((call) => call === "disable")).toHaveLength(1);
    expect(running.playerCalls).toContain("stop");
  });
});

describe("TimerService defaults", () => {
  it("uses settings durations for the initial state", async () => {
    const h = makeHarness();
    await h.service.hydrate();
    expect(h.service.snapshot().remainingMs).toBe(
      toDurations(DEFAULT_SETTINGS).focusMs,
    );
  });
});

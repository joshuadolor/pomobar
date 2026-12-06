import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { DEFAULT_SETTINGS } from "@domain/settings";
import type { CompletedSession, TimerSnapshot } from "@domain/types";
import { readJsonFile, writeJsonAtomic } from "@adapters/file-json";
import {
  FileSessionLog,
  FileSettingsStore,
  FileTimerStateStore,
} from "@adapters/file-stores";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "pomobar-test-"));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const snapshot: TimerSnapshot = {
  phase: "focus",
  mode: "idle",
  endsAt: null,
  remainingMs: 25 * 60_000,
  completedFocus: 2,
  focusInCycle: 2,
  startedAt: null,
  lastTickAt: null,
};

const session: CompletedSession = {
  id: "focus-123",
  phase: "focus",
  startedAt: 0,
  endedAt: 25 * 60_000,
  plannedMs: 25 * 60_000,
  actualMs: 25 * 60_000,
};

describe("readJsonFile / writeJsonAtomic", () => {
  it("returns null for a missing file and for malformed JSON, keeping the file", async () => {
    const missing = join(dir, "nope.json");
    expect(await readJsonFile(missing)).toBeNull();

    const corrupt = join(dir, "corrupt.json");
    await writeFile(corrupt, "{ not json", "utf8");
    expect(await readJsonFile(corrupt)).toBeNull();
    expect(existsSync(corrupt)).toBe(true);
  });

  it("writes nested directories atomically and round-trips", async () => {
    const file = join(dir, "deep", "nested", "value.json");
    await writeJsonAtomic(file, { hello: "world" });

    expect(await readJsonFile(file)).toEqual({ hello: "world" });
    const raw = await readFile(file, "utf8");
    expect(raw).toContain('"hello"');
  });
});

describe("FileSettingsStore", () => {
  it("round-trips settings", async () => {
    const store = new FileSettingsStore(join(dir, "settings.json"));
    const settings = { ...DEFAULT_SETTINGS, focusMinutes: 50, youtubeUrl: "" };
    await store.save(settings);

    expect(await store.load()).toEqual(settings);
  });

  it("sanitizes junk and never throws", async () => {
    const file = join(dir, "settings.json");
    await writeFile(
      file,
      JSON.stringify({ focusMinutes: "9999", showTrayTime: "nope" }),
      "utf8",
    );
    const store = new FileSettingsStore(file);
    const loaded = await store.load();

    expect(loaded.focusMinutes).toBe(180);
    expect(loaded.showTrayTime).toBe(DEFAULT_SETTINGS.showTrayTime);

    const broken = new FileSettingsStore(join(dir, "broken.json"));
    await writeFile(join(dir, "broken.json"), "{{{", "utf8");
    expect(await broken.load()).toEqual(DEFAULT_SETTINGS);
  });
});

describe("FileTimerStateStore", () => {
  it("round-trips a valid snapshot", async () => {
    const store = new FileTimerStateStore(join(dir, "state.json"));
    await store.save(snapshot);
    expect(await store.load()).toEqual(snapshot);
  });

  it("rejects corrupt JSON and bad shapes", async () => {
    const file = join(dir, "state.json");
    const store = new FileTimerStateStore(file);

    await writeFile(file, "not json", "utf8");
    expect(await store.load()).toBeNull();

    await writeFile(
      file,
      JSON.stringify({ ...snapshot, mode: "sleeping" }),
      "utf8",
    );
    expect(await store.load()).toBeNull();

    await writeFile(
      file,
      JSON.stringify({ ...snapshot, remainingMs: "soon" }),
      "utf8",
    );
    expect(await store.load()).toBeNull();
  });
});

describe("FileSessionLog", () => {
  it("handles a missing file and appends one JSON line per session", async () => {
    const file = join(dir, "sessions.log");
    const log = new FileSessionLog(file);

    expect(await log.all()).toEqual([]);

    await log.append(session);
    await log.append({ ...session, id: "focus-456", endedAt: 30 * 60_000 });

    const all = await log.all();
    expect(all).toHaveLength(2);
    expect(all[0]?.id).toBe("focus-123");

    const raw = await readFile(file, "utf8");
    expect(raw.trim().split("\n")).toHaveLength(2);
  });

  it("skips malformed lines", async () => {
    const file = join(dir, "sessions.log");
    await writeFile(
      file,
      `${JSON.stringify(session)}\nnot json\n{"id":42}\n\n${JSON.stringify({
        ...session,
        id: "focus-789",
      })}\n`,
      "utf8",
    );

    const all = await new FileSessionLog(file).all();
    expect(all.map((s) => s.id)).toEqual(["focus-123", "focus-789"]);
  });
});

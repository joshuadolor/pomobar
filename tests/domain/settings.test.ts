import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  sanitizeSettings,
  toDurations,
  withDurations,
} from "@domain/settings";

describe("DEFAULT_SETTINGS", () => {
  it("matches the product defaults", () => {
    expect(DEFAULT_SETTINGS).toEqual({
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
    });
  });
});

describe("toDurations", () => {
  it("converts minutes to integer milliseconds", () => {
    expect(toDurations(DEFAULT_SETTINGS)).toEqual({
      focusMs: 25 * 60_000,
      shortBreakMs: 5 * 60_000,
      longBreakMs: 15 * 60_000,
      longBreakEvery: 4,
    });
  });

  it("clamps negatives to the minimum", () => {
    const d = toDurations({
      ...DEFAULT_SETTINGS,
      focusMinutes: -50,
      shortBreakMinutes: 0,
      longBreakMinutes: -1,
      longBreakEvery: -3,
    });
    expect(d.focusMs).toBe(60_000);
    expect(d.shortBreakMs).toBe(60_000);
    expect(d.longBreakMs).toBe(60_000);
    expect(d.longBreakEvery).toBe(1);
  });

  it("clamps overflow to the maximum for each field", () => {
    const d = toDurations({
      ...DEFAULT_SETTINGS,
      focusMinutes: 999,
      shortBreakMinutes: 999,
      longBreakMinutes: 999,
      longBreakEvery: 99,
    });
    expect(d.focusMs).toBe(180 * 60_000);
    expect(d.shortBreakMs).toBe(60 * 60_000);
    expect(d.longBreakMs).toBe(120 * 60_000);
    expect(d.longBreakEvery).toBe(12);
  });

  it("returns integer milliseconds for fractional minutes", () => {
    const d = toDurations({ ...DEFAULT_SETTINGS, focusMinutes: 24.6 });
    expect(d.focusMs).toBe(1_476_000);
    expect(Number.isInteger(d.focusMs)).toBe(true);
  });
});

describe("sanitizeSettings", () => {
  it("returns defaults for non-object junk", () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings("garbage")).toEqual(DEFAULT_SETTINGS);
    expect(sanitizeSettings(42)).toEqual(DEFAULT_SETTINGS);
  });

  it("merges a partial object over the defaults", () => {
    const s = sanitizeSettings({ focusMinutes: 30, youtubeUrl: "  https://youtu.be/x  " });
    expect(s.focusMinutes).toBe(30);
    expect(s.youtubeUrl).toBe("https://youtu.be/x");
    expect(s.shortBreakMinutes).toBe(DEFAULT_SETTINGS.shortBreakMinutes);
    expect(s.soundEnabled).toBe(DEFAULT_SETTINGS.soundEnabled);
    expect(s.autoStartBreaks).toBe(DEFAULT_SETTINGS.autoStartBreaks);
  });

  it("clamps negative and overflowing numbers", () => {
    const s = sanitizeSettings({
      focusMinutes: -10,
      shortBreakMinutes: 1_000,
      longBreakMinutes: 1_000,
      longBreakEvery: 0,
    });
    expect(s.focusMinutes).toBe(1);
    expect(s.shortBreakMinutes).toBe(60);
    expect(s.longBreakMinutes).toBe(120);
    expect(s.longBreakEvery).toBe(1);
  });

  it("coerces numeric strings but falls back on NaN", () => {
    expect(sanitizeSettings({ focusMinutes: "40" }).focusMinutes).toBe(40);
    expect(sanitizeSettings({ focusMinutes: "nope" }).focusMinutes).toBe(25);
    expect(sanitizeSettings({ focusMinutes: Infinity }).focusMinutes).toBe(25);
  });

  it("only accepts real booleans for boolean fields", () => {
    const s = sanitizeSettings({
      soundEnabled: "false",
      launchAtLogin: 1,
      showTrayTime: "true",
    });
    expect(s.soundEnabled).toBe(true);
    expect(s.launchAtLogin).toBe(false);
    expect(s.showTrayTime).toBe(true);
    expect(sanitizeSettings({ autoStartFocus: true }).autoStartFocus).toBe(true);
  });

  it("trims strings and drops unknown keys", () => {
    const s = sanitizeSettings({
      youtubeUrl: "  https://youtu.be/jfKfPfyJRdk ",
      dndShortcutName: "  Do Not Disturb ",
      somethingUnknown: "ignored",
    });
    expect(s.youtubeUrl).toBe("https://youtu.be/jfKfPfyJRdk");
    expect(s.dndShortcutName).toBe("Do Not Disturb");
    expect(Object.keys(s)).not.toContain("somethingUnknown");
  });
});

describe("withDurations", () => {
  it("round-trips through toDurations", () => {
    const d = toDurations(DEFAULT_SETTINGS);
    expect(withDurations(DEFAULT_SETTINGS, d)).toEqual(DEFAULT_SETTINGS);
  });

  it("overrides only the duration fields", () => {
    const s = withDurations(
      { ...DEFAULT_SETTINGS, youtubeUrl: "https://youtu.be/x" },
      {
        focusMs: 90 * 60_000,
        shortBreakMs: 10 * 60_000,
        longBreakMs: 30 * 60_000,
        longBreakEvery: 3,
      },
    );
    expect(s.focusMinutes).toBe(90);
    expect(s.shortBreakMinutes).toBe(10);
    expect(s.longBreakMinutes).toBe(30);
    expect(s.longBreakEvery).toBe(3);
    expect(s.youtubeUrl).toBe("https://youtu.be/x");
  });
});

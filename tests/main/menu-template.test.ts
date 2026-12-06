import { describe, expect, it } from "vitest";
import type { TimerSnapshot } from "@domain/index";
import {
  buildAppMenu,
  buildTrayMenu,
  type MenuItemSpec,
} from "../../src/main/menu-template";

const base: TimerSnapshot = {
  phase: "focus",
  mode: "idle",
  endsAt: null,
  remainingMs: 25 * 60_000,
  completedFocus: 0,
  focusInCycle: 0,
  startedAt: null,
  lastTickAt: null,
};

const running: TimerSnapshot = { ...base, mode: "running", endsAt: 1_000_000 };
const paused: TimerSnapshot = { ...base, mode: "paused" };

function item(items: MenuItemSpec[], id: string): MenuItemSpec {
  const found = items.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`missing menu item ${id}`);
  return found;
}

describe("buildTrayMenu labels", () => {
  it("says Pause focus while a focus session runs", () => {
    expect(item(buildTrayMenu(running, { miniVisible: false, isMac: true }), "toggle").label).toBe(
      "Pause focus",
    );
  });

  it("says Pause short break while a short break runs", () => {
    const state: TimerSnapshot = { ...running, phase: "shortBreak" };
    expect(item(buildTrayMenu(state, { miniVisible: false, isMac: true }), "toggle").label).toBe(
      "Pause short break",
    );
  });

  it("says Start focus when idle", () => {
    expect(item(buildTrayMenu(base, { miniVisible: false, isMac: true }), "toggle").label).toBe(
      "Start focus",
    );
  });

  it("says Resume long break when paused in a long break", () => {
    const state: TimerSnapshot = { ...paused, phase: "longBreak" };
    expect(item(buildTrayMenu(state, { miniVisible: false, isMac: true }), "toggle").label).toBe(
      "Resume long break",
    );
  });
});

describe("buildTrayMenu skip label", () => {
  it("points to a short break during an early focus session", () => {
    expect(item(buildTrayMenu(base, { miniVisible: false, isMac: true }), "skip").label).toBe(
      "Skip to short break",
    );
  });

  it("points to a long break on the fourth focus session", () => {
    const state: TimerSnapshot = { ...base, focusInCycle: 3 };
    expect(item(buildTrayMenu(state, { miniVisible: false, isMac: true }), "skip").label).toBe(
      "Skip to long break",
    );
  });

  it("points back to focus while on a break", () => {
    const state: TimerSnapshot = { ...base, phase: "shortBreak" };
    expect(item(buildTrayMenu(state, { miniVisible: false, isMac: true }), "skip").label).toBe(
      "Skip to focus",
    );
  });
});

describe("buildTrayMenu structure", () => {
  it("checks the mini timer box only while the mini window is visible", () => {
    expect(
      item(buildTrayMenu(base, { miniVisible: true, isMac: true }), "mini").checked,
    ).toBe(true);
    expect(
      item(buildTrayMenu(base, { miniVisible: false, isMac: true }), "mini").checked,
    ).toBe(false);
  });

  it("keeps separators in the expected order", () => {
    const items = buildTrayMenu(base, { miniVisible: false, isMac: true });
    const separators = items
      .filter((candidate) => candidate.type === "separator")
      .map((candidate) => candidate.id);
    expect(separators).toEqual(["separator-1", "separator-2"]);

    const ids = items.map((candidate) => candidate.id);
    expect(ids.indexOf("reset")).toBeLessThan(ids.indexOf("separator-1"));
    expect(ids.indexOf("separator-1")).toBeLessThan(ids.indexOf("show"));
    expect(ids.indexOf("mini")).toBeLessThan(ids.indexOf("separator-2"));
    expect(ids.indexOf("separator-2")).toBeLessThan(ids.indexOf("quit"));
  });

  it("always gives Quit the standard accelerator", () => {
    expect(item(buildTrayMenu(base, { miniVisible: false, isMac: false }), "quit").accelerator).toBe(
      "CommandOrControl+Q",
    );
  });

  it("does not put the global toggle shortcut on the tray menu", () => {
    expect(
      item(buildTrayMenu(base, { miniVisible: false, isMac: true }), "show")
        .accelerator,
    ).toBeUndefined();
    expect(
      item(buildTrayMenu(base, { miniVisible: false, isMac: false }), "show")
        .accelerator,
    ).toBeUndefined();
  });
});

describe("buildAppMenu", () => {
  it("includes an app menu on macOS and always includes Edit and Window menus", () => {
    const sections = buildAppMenu(true);
    expect(sections.map((section) => section.label)).toEqual(["Pomobar", "Edit", "Window"]);
    expect(sections[0]?.items.some((entry) => entry.role === "quit")).toBe(true);
  });

  it("omits the app menu off macOS but keeps editing roles", () => {
    const sections = buildAppMenu(false);
    expect(sections.map((section) => section.label)).toEqual(["Edit", "Window"]);
    const edit = sections[0];
    const roles = edit?.items.map((entry) => entry.role) ?? [];
    expect(roles).toContain("undo");
    expect(roles).toContain("redo");
    expect(roles).toContain("cut");
    expect(roles).toContain("copy");
    expect(roles).toContain("paste");
    expect(roles).toContain("selectAll");
  });
});

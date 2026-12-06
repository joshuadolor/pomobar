import type { TimerSnapshot } from "@domain/index";
import { phaseLabel } from "@application/presenters";
import { APP_NAME } from "@shared/app";

export interface MenuItemSpec {
  id: string; // "toggle" | "skip" | "reset" | "show" | "stats" | "settings" | "mini" | "quit"
  label: string;
  type?: "normal" | "separator" | "checkbox";
  enabled?: boolean;
  checked?: boolean;
  accelerator?: string;
}

export type AppMenuRole =
  | "about"
  | "hide"
  | "hideOthers"
  | "unhide"
  | "quit"
  | "undo"
  | "redo"
  | "cut"
  | "copy"
  | "paste"
  | "selectAll"
  | "minimize"
  | "zoom"
  | "close"
  | "front";

export interface AppMenuItemSpec {
  label: string;
  role?: AppMenuRole;
  accelerator?: string;
  type?: "normal" | "separator";
}

export interface AppMenuSection {
  label: string;
  items: AppMenuItemSpec[];
}

const SHOW_ACCELERATOR = "CommandOrControl+Shift+M";
const QUIT_ACCELERATOR = "CommandOrControl+Q";

function verbFor(state: TimerSnapshot): "Pause" | "Start" | "Resume" {
  switch (state.mode) {
    case "running":
      return "Pause";
    case "paused":
      return "Resume";
    case "idle":
      return "Start";
  }
}

function skipLabel(state: TimerSnapshot, longBreakEvery: number): string {
  if (state.phase !== "focus") return "Skip to focus";
  const nextIsLong = state.focusInCycle + 1 >= longBreakEvery;
  return nextIsLong ? "Skip to long break" : "Skip to short break";
}

/**
 * Pure menu description for the tray context menu. The cycle length is the
 * standard four-session cycle because the brief's snapshot carries the
 * per-cycle counter but not the configured break interval.
 */
export function buildTrayMenu(
  state: TimerSnapshot,
  opts: { miniVisible: boolean; isMac: boolean },
): MenuItemSpec[] {
  const phaseWord = phaseLabel(state.phase).toLowerCase();

  return [
    {
      id: "toggle",
      label: `${verbFor(state)} ${phaseWord}`,
      enabled: true,
    },
    {
      id: "skip",
      label: skipLabel(state, 4),
      enabled: true,
    },
    {
      id: "reset",
      label: "Reset timer",
      enabled: true,
    },
    { id: "separator-1", label: "", type: "separator" },
    {
      id: "show",
      label: "Open Pomobar",
      enabled: true,
      ...(opts.isMac ? { accelerator: SHOW_ACCELERATOR } : {}),
    },
    {
      id: "stats",
      label: "Statistics…",
      enabled: true,
    },
    {
      id: "settings",
      label: "Settings…",
      enabled: true,
    },
    {
      id: "mini",
      label: "Mini timer",
      type: "checkbox",
      checked: opts.miniVisible,
      enabled: true,
    },
    { id: "separator-2", label: "", type: "separator" },
    {
      id: "quit",
      label: "Quit Pomobar",
      enabled: true,
      accelerator: QUIT_ACCELERATOR,
    },
  ];
}

/** Minimal application menu, mostly for macOS text editing shortcuts. */
export function buildAppMenu(isMac: boolean): AppMenuSection[] {
  const sections: AppMenuSection[] = [];

  if (isMac) {
    sections.push({
      label: APP_NAME,
      items: [
        { label: `About ${APP_NAME}`, role: "about" },
        { label: "", type: "separator" },
        { label: `Hide ${APP_NAME}`, role: "hide" },
        { label: "Hide Others", role: "hideOthers" },
        { label: "Show All", role: "unhide" },
        { label: "", type: "separator" },
        { label: `Quit ${APP_NAME}`, role: "quit" },
      ],
    });
  }

  sections.push({
    label: "Edit",
    items: [
      { label: "Undo", role: "undo" },
      { label: "Redo", role: "redo" },
      { label: "", type: "separator" },
      { label: "Cut", role: "cut" },
      { label: "Copy", role: "copy" },
      { label: "Paste", role: "paste" },
      { label: "Select All", role: "selectAll" },
    ],
  });

  sections.push({
    label: "Window",
    items: [
      { label: "Minimize", role: "minimize" },
      { label: "Zoom", role: "zoom" },
      { label: "Close", role: "close" },
      { label: "", type: "separator" },
      { label: "Bring All to Front", role: "front" },
    ],
  });

  return sections;
}

/** Used by the main process when wiring settings to menu state. */
export function menuKeyFor(state: TimerSnapshot): string {
  return `${state.mode}|${state.phase}|${state.completedFocus}`;
}

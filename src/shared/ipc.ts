import type { CompletedSession, Settings, StatsSummary, TimerSnapshot } from "@domain/index";

export interface Bootstrap {
  snapshot: TimerSnapshot;
  settings: Settings;
  stats: StatsSummary;
  version: string;
  platform: string;
  isMac: boolean;
  shortcuts: { toggle: string };
  firstRun: boolean;
}

export type PlayerStatus = "idle" | "loading" | "playing" | "paused" | "error";

/** The video panel's rect, in CSS/DIP pixels relative to the window content. */
export interface PlayerRect {
  x: number;
  y: number;
  width: number;
  height: number;
}
export type Route = "timer" | "stats" | "settings";

export interface VideoMeta {
  title: string;
  channel: string;
}

export const IPC = {
  bootstrap: "pomobar:bootstrap",
  timerToggle: "pomobar:timer:toggle",
  timerStart: "pomobar:timer:start",
  timerPause: "pomobar:timer:pause",
  timerSkip: "pomobar:timer:skip",
  timerReset: "pomobar:timer:reset",
  timerStateGet: "pomobar:timer:state",
  settingsUpdate: "pomobar:settings:update",
  statsGet: "pomobar:stats:get",
  sessionsList: "pomobar:sessions:list",
  youtubeSetBounds: "pomobar:youtube:set-bounds",
  youtubeSetVisible: "pomobar:youtube:set-visible",
  dndTest: "pomobar:dnd:test",
  windowHide: "pomobar:window:hide",
  windowShow: "pomobar:window:show",
  windowSetExpanded: "pomobar:window:set-expanded",
  miniToggle: "pomobar:mini:toggle",
  miniClose: "pomobar:mini:close",
  openExternal: "pomobar:shell:open-external",
  quit: "pomobar:app:quit",
  videoMeta: "pomobar:youtube:meta",
  evtTimerState: "pomobar:evt:timer-state",
  evtSettings: "pomobar:evt:settings",
  evtNavigate: "pomobar:evt:navigate",
  evtMiniVisibility: "pomobar:evt:mini-visibility",
  evtStats: "pomobar:evt:stats",
  evtPlayerStatus: "pomobar:evt:player-status",
} as const;

export interface PomobarApi {
  bootstrap(): Promise<Bootstrap>;
  timer: {
    toggle(): Promise<TimerSnapshot>;
    start(): Promise<TimerSnapshot>;
    pause(): Promise<TimerSnapshot>;
    skip(): Promise<TimerSnapshot>;
    reset(): Promise<TimerSnapshot>;
    state(): Promise<TimerSnapshot>;
  };
  settings: { update(patch: Partial<Settings>): Promise<Settings> };
  stats(): Promise<StatsSummary>;
  sessions(limit?: number): Promise<CompletedSession[]>;
  player: {
    setBounds(rect: PlayerRect): void;
    setVisible(visible: boolean): void;
  };
  dnd: { test(): Promise<boolean> };
  youtube: { meta(videoId: string): Promise<VideoMeta | null> };
  window: {
    hide(): void;
    show(): void;
    setExpanded(expanded: boolean): void;
    toggleMini(): Promise<boolean>;
    closeMini(): void;
    openExternal(url: string): void;
    quit(): void;
  };
  on: {
    timerState(cb: (s: TimerSnapshot) => void): () => void;
    settings(cb: (s: Settings) => void): () => void;
    navigate(cb: (route: Route) => void): () => void;
    status(cb: (status: PlayerStatus) => void): () => void;
    miniVisibility(cb: (visible: boolean) => void): () => void;
    stats(cb: (s: StatsSummary) => void): () => void;
  };
  platform: string;
  isMac: boolean;
}

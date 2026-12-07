import { contextBridge, ipcRenderer } from "electron";
import type { IpcRendererEvent } from "electron";
import type { CompletedSession, Settings, StatsSummary, TimerSnapshot } from "@domain/index";
import { IPC } from "@shared/ipc";
import type {
  Bootstrap,
  PlayerStatus,
  PomobarApi,
  Route,
  VideoMeta,
} from "@shared/ipc";

const platform = process.platform;
const isMac = platform === "darwin";

function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  return ipcRenderer.invoke(channel, ...args) as Promise<T>;
}

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, payload: T): void => {
    cb(payload);
  };
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: PomobarApi = {
  bootstrap: () => invoke<Bootstrap>(IPC.bootstrap),
  timer: {
    toggle: () => invoke<TimerSnapshot>(IPC.timerToggle),
    start: () => invoke<TimerSnapshot>(IPC.timerStart),
    pause: () => invoke<TimerSnapshot>(IPC.timerPause),
    skip: () => invoke<TimerSnapshot>(IPC.timerSkip),
    reset: () => invoke<TimerSnapshot>(IPC.timerReset),
    state: () => invoke<TimerSnapshot>(IPC.timerStateGet),
  },
  settings: {
    update: (patch: Partial<Settings>) =>
      invoke<Settings>(IPC.settingsUpdate, patch),
  },
  stats: () => invoke<StatsSummary>(IPC.statsGet),
  sessions: (limit?: number) =>
    invoke<CompletedSession[]>(IPC.sessionsList, limit),
  player: {
    setBounds: (rect) => {
      ipcRenderer.send(IPC.youtubeSetBounds, rect);
    },
    setVisible: (visible) => {
      ipcRenderer.send(IPC.youtubeSetVisible, visible);
    },
  },
  dnd: { test: () => invoke<boolean>(IPC.dndTest) },
  youtube: {
    meta: (videoId: string) =>
      invoke<VideoMeta | null>(IPC.videoMeta, videoId),
  },
  window: {
    hide: () => {
      ipcRenderer.send(IPC.windowHide);
    },
    show: () => {
      ipcRenderer.send(IPC.windowShow);
    },
    setExpanded: (expanded: boolean) => {
      ipcRenderer.send(IPC.windowSetExpanded, expanded);
    },
    toggleMini: () => invoke<boolean>(IPC.miniToggle),
    closeMini: () => {
      ipcRenderer.send(IPC.miniClose);
    },
    openExternal: (url: string) => {
      ipcRenderer.send(IPC.openExternal, url);
    },
    quit: () => {
      ipcRenderer.send(IPC.quit);
    },
  },
  on: {
    timerState: (cb) => subscribe<TimerSnapshot>(IPC.evtTimerState, cb),
    settings: (cb) => subscribe<Settings>(IPC.evtSettings, cb),
    navigate: (cb) => subscribe<Route>(IPC.evtNavigate, cb),
    status: (cb) => subscribe<PlayerStatus>(IPC.evtPlayerStatus, cb),
    miniVisibility: (cb) => subscribe<boolean>(IPC.evtMiniVisibility, cb),
    stats: (cb) => subscribe<StatsSummary>(IPC.evtStats, cb),
  },
  platform,
  isMac,
};

contextBridge.exposeInMainWorld("pomobar", api);
contextBridge.exposeInMainWorld("pomobarPlatform", platform);

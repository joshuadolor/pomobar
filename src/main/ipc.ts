import { app, ipcMain, shell } from "electron";
import type { BrowserWindow, WebContents } from "electron";
import { sanitizeSettings } from "@domain/index";
import type { Settings } from "@domain/index";
import type { StatsService } from "@application/stats-service";
import type { TimerService } from "@application/timer-service";
import { IPC } from "@shared/ipc";
import type { Bootstrap } from "@shared/ipc";
import type { DndBridge } from "./dnd-bridge";
import type { YouTubeViewPlayer } from "./youtube-view";
import { clampBounds } from "./youtube-view-helpers";
import type { PlayerRect } from "./youtube-view-helpers";
import type { VideoMetaService } from "./youtube-meta";

export interface IpcDeps {
  timer: TimerService;
  stats: StatsService;
  player: YouTubeViewPlayer;
  dnd: DndBridge;
  videoMeta: VideoMetaService;
  isFirstRun: () => boolean;
  toggleShortcut: string;
  getMainWindow: () => BrowserWindow | null;
  getMiniWindow: () => BrowserWindow | null;
  hideWindow: () => void;
  showWindow: () => void;
  setExpanded: (expanded: boolean) => void;
  toggleMini: () => Promise<boolean>;
  closeMini: () => void;
  quit: () => void;
  applySettings: (settings: Settings) => void;
  broadcast: (channel: string, payload: unknown) => void;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRect(value: unknown): value is PlayerRect {
  if (!isPlainObject(value)) return false;
  for (const key of ["x", "y", "width", "height"] as const) {
    const part = value[key];
    if (
      typeof part !== "number" ||
      !Number.isInteger(part) ||
      part < 0
    ) {
      return false;
    }
  }
  return true;
}

export function registerIpcHandlers(deps: IpcDeps): void {
  const bootstrap = async (): Promise<Bootstrap> => ({
    snapshot: deps.timer.snapshot(),
    settings: deps.timer.currentSettings(),
    stats: await deps.stats.summary(Date.now()),
    version: app.getVersion(),
    platform: process.platform,
    isMac: process.platform === "darwin",
    shortcuts: { toggle: deps.toggleShortcut },
    firstRun: deps.isFirstRun(),
  });

  ipcMain.handle(IPC.bootstrap, async (event) => {
    if (event.sender.isDestroyed()) throw new Error("Sender window is gone");
    return bootstrap();
  });

  ipcMain.handle(IPC.timerToggle, async (event) => {
    if (event.sender.isDestroyed()) return deps.timer.snapshot();
    await deps.timer.toggle();
    return deps.timer.snapshot();
  });

  ipcMain.handle(IPC.timerStart, async (event) => {
    if (event.sender.isDestroyed()) return deps.timer.snapshot();
    await deps.timer.start();
    return deps.timer.snapshot();
  });

  ipcMain.handle(IPC.timerPause, async (event) => {
    if (event.sender.isDestroyed()) return deps.timer.snapshot();
    await deps.timer.pause();
    return deps.timer.snapshot();
  });

  ipcMain.handle(IPC.timerSkip, async (event) => {
    if (event.sender.isDestroyed()) return deps.timer.snapshot();
    await deps.timer.skip();
    return deps.timer.snapshot();
  });

  ipcMain.handle(IPC.timerReset, async (event) => {
    if (event.sender.isDestroyed()) return deps.timer.snapshot();
    await deps.timer.reset();
    return deps.timer.snapshot();
  });

  ipcMain.handle(IPC.timerStateGet, (event) => {
    if (event.sender.isDestroyed()) return deps.timer.snapshot();
    return deps.timer.snapshot();
  });

  ipcMain.handle(IPC.settingsUpdate, async (event, patch: unknown) => {
    const current = deps.timer.currentSettings();
    if (event.sender.isDestroyed()) return current;
    if (!isPlainObject(patch)) throw new Error("Invalid settings patch");

    const merged = sanitizeSettings({ ...current, ...patch });
    await deps.timer.updateSettings(merged);
    const saved = deps.timer.currentSettings();
    deps.applySettings(saved);
    return saved;
  });

  ipcMain.handle(IPC.statsGet, async (event) => {
    if (event.sender.isDestroyed()) return deps.stats.summary(Date.now());
    return deps.stats.summary(Date.now());
  });

  ipcMain.handle(IPC.sessionsList, async (event, limit: unknown) => {
    if (event.sender.isDestroyed()) return [];
    const resolved = typeof limit === "number" && Number.isFinite(limit) ? limit : 20;
    return deps.stats.recent(resolved);
  });

  const fromMainWindow = (sender: WebContents): boolean => {
    const main = deps.getMainWindow();
    return (
      main !== null &&
      !main.isDestroyed() &&
      !sender.isDestroyed() &&
      sender === main.webContents
    );
  };

  ipcMain.on(IPC.youtubeSetBounds, (event, rect: unknown) => {
    // The mini window has no player and must not move the main one's view.
    if (!fromMainWindow(event.sender)) return;
    if (!isRect(rect)) return;

    const main = deps.getMainWindow();
    if (main === null || main.isDestroyed()) return;
    const content = main.getContentBounds();
    deps.player.setBounds(
      clampBounds(rect, { width: content.width, height: content.height }),
    );
  });

  ipcMain.on(IPC.youtubeSetVisible, (event, visible: unknown) => {
    if (!fromMainWindow(event.sender)) return;
    if (typeof visible !== "boolean") return;
    deps.player.setVisible(visible);
  });

  ipcMain.on(IPC.windowSetExpanded, (event, value: unknown) => {
    // The mini window never renders the panel and must keep its own size.
    if (!fromMainWindow(event.sender)) return;
    if (typeof value !== "boolean") return;
    deps.setExpanded(value);
  });

  ipcMain.handle(IPC.videoMeta, async (event, videoId: unknown) => {
    if (event.sender.isDestroyed()) return null;
    if (typeof videoId !== "string") return null;
    return deps.videoMeta.lookup(videoId);
  });

  ipcMain.handle(IPC.dndTest, async (event) => {
    if (event.sender.isDestroyed()) return false;
    const shortcutName = deps.timer.currentSettings().dndShortcutName.trim();
    if (shortcutName === "") return false;
    await deps.dnd.enable();
    // The Shortcut is a toggle: flip it back shortly so testing never leaves
    // the user's Do Not Disturb switched on.
    setTimeout(() => {
      deps.dnd.disable();
    }, 1500);
    return true;
  });

  ipcMain.on(IPC.windowHide, () => deps.hideWindow());
  ipcMain.on(IPC.windowShow, () => deps.showWindow());
  ipcMain.on(IPC.miniClose, () => deps.closeMini());
  ipcMain.on(IPC.quit, () => deps.quit());

  ipcMain.handle(IPC.miniToggle, async () => deps.toggleMini());

  ipcMain.on(IPC.openExternal, (_event, rawUrl: unknown) => {
    if (typeof rawUrl !== "string") return;

    let url: URL;
    try {
      url = new URL(rawUrl);
    } catch {
      return;
    }
    if (url.protocol !== "https:") return;

    void shell.openExternal(url.toString()).catch((error: unknown) => {
      console.error(`[pomobar] openExternal failed: ${String(error)}`);
    });
  });
}

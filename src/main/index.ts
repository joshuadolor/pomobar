import path from "node:path";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Menu, Notification, app, globalShortcut, powerMonitor, powerSaveBlocker } from "electron";
import type { BrowserWindow } from "electron";
import { DEFAULT_SETTINGS } from "@domain/index";
import type { Settings } from "@domain/index";
import {
  FileSessionLog,
  FileSettingsStore,
  FileTimerStateStore,
  NodeClock,
} from "@adapters/index";
import type { NotificationPort } from "@application/ports";
import { StatsService } from "@application/stats-service";
import { TimerService } from "@application/timer-service";
import { APP_ID, APP_NAME } from "@shared/app";
import { IPC } from "@shared/ipc";
import type { Route } from "@shared/ipc";
import {
  registerAppProtocolHandler,
  registerAppProtocolScheme,
} from "./app-protocol";
import { DndBridge } from "./dnd-bridge";
import { registerIpcHandlers } from "./ipc";
import { YouTubeViewPlayer } from "./youtube-view";
import { TOGGLE_SHORTCUT, shortcutRegistration } from "./shortcuts";
import { createVideoMetaService } from "./youtube-meta";
import { createApplicationMenu, createTray } from "./tray";
import type { TrayController } from "./tray";
import {
  closeMiniWindow,
  createMainWindow,
  createMiniWindow,
  getMainWindow,
  getMiniWindow,
  hideWindow,
  setExpanded,
  showWindow,
  toggleMainWindow,
  toggleMiniWindow,
} from "./window";
import { menuKeyFor } from "./menu-template";

const moduleDir = path.dirname(fileURLToPath(import.meta.url));

// Must run before the app is ready so the custom scheme gets its privileges.
registerAppProtocolScheme();

class NotificationBridge implements NotificationPort {
  constructor(
    private readonly settings: { get(): Pick<Settings, "soundEnabled"> },
    private readonly onActivate: () => void,
  ) {}

  notify(input: { title: string; body: string }): void {
    if (!Notification.isSupported()) return;
    try {
      const notification = new Notification({
        title: input.title,
        body: input.body,
        silent: !this.settings.get().soundEnabled,
      });
      notification.on("click", () => {
        this.onActivate();
      });
      notification.show();
    } catch (error) {
      console.error(`[pomobar] notification failed: ${String(error)}`);
    }
  }
}

let timer: TimerService | null = null;
let player: YouTubeViewPlayer | null = null;
let dnd: DndBridge | null = null;
let trayController: TrayController | null = null;
let tickTimer: NodeJS.Timeout | null = null;
let preventSuspensionId: number | null = null;
let previousMode: string | null = null;
let lastMenuKey = "";
let firstRun = false;
let miniWired = false;
let cleanup = (): void => undefined;

function broadcast(channel: string, payload: unknown): void {
  for (const win of [getMainWindow(), getMiniWindow()]) {
    if (win !== null && !win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

function applyLoginItem(settings: Settings): void {
  if (process.platform !== "darwin" && process.platform !== "win32") return;
  try {
    app.setLoginItemSettings({ openAtLogin: settings.launchAtLogin });
  } catch (error) {
    console.error(`[pomobar] login item update failed: ${String(error)}`);
  }
}

function handleStateChange(state: ReturnType<TimerService["snapshot"]>): void {
  trayController?.refresh();

  if (state.mode !== previousMode) {
    previousMode = state.mode;
    if (state.mode === "running" && preventSuspensionId === null) {
      try {
        preventSuspensionId = powerSaveBlocker.start(
          "prevent-app-suspension",
        );
      } catch (error) {
        console.error(
          `[pomobar] power save blocker failed: ${String(error)}`,
        );
      }
    } else if (state.mode !== "running" && preventSuspensionId !== null) {
      try {
        powerSaveBlocker.stop(preventSuspensionId);
      } catch (error) {
        console.error(
          `[pomobar] power save blocker stop failed: ${String(error)}`,
        );
      }
      preventSuspensionId = null;
    }
  }

  const key = menuKeyFor(state);
  if (key !== lastMenuKey) {
    lastMenuKey = key;
    trayController?.rebuild();
  }

  broadcast(IPC.evtTimerState, state);
}

function applySettings(settings: Settings): void {
  applyLoginItem(settings);
  trayController?.refresh();
  lastMenuKey = "";
  trayController?.rebuild();
  broadcast(IPC.evtSettings, settings);
}

function navigate(route: Route): void {
  showWindow(true);
  const win = getMainWindow();
  if (win !== null && !win.isDestroyed()) {
    win.webContents.send(IPC.evtNavigate, route);
  }
}

function ensureMiniWindow(): BrowserWindow {
  const win = createMiniWindow();
  if (!miniWired) {
    miniWired = true;
    win.on("show", () => broadcast(IPC.evtMiniVisibility, true));
    win.on("hide", () => broadcast(IPC.evtMiniVisibility, false));
  }
  return win;
}

async function toggleMini(): Promise<boolean> {
  ensureMiniWindow();
  return toggleMiniWindow();
}

function quit(): void {
  app.quit();
}

app.setName(APP_NAME);
app.setAppUserModelId(APP_ID);

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    showWindow(true);
  });

  app.on("activate", () => {
    showWindow(true);
  });

  // Tray app: closing every window must not stop the process.
  app.on("window-all-closed", () => undefined);

  app.on("before-quit", () => {
    app.isQuitting = true;
    cleanup();
    // cleanup() already destroys the player; this keeps the teardown explicit
    // and covers a quit that races a half-finished bootstrap.
    player?.destroy();
  });

  void app
    .whenReady()
    .then(bootstrap)
    .catch((error: unknown) => {
      console.error(`[pomobar] startup failed: ${String(error)}`);
      app.quit();
    });
}

async function bootstrap(): Promise<void> {
  if (app.isPackaged) {
    registerAppProtocolHandler(path.join(moduleDir, "../renderer"));
  }

  const userData = app.getPath("userData");
  const settingsPath = path.join(userData, "settings.json");
  const statePath = path.join(userData, "timer-state.json");
  const sessionsPath = path.join(userData, "sessions.jsonl");

  firstRun = !existsSync(settingsPath);

  const clock = new NodeClock();
  const settingsStore = new FileSettingsStore(settingsPath);
  const stateStore = new FileTimerStateStore(statePath);
  const sessions = new FileSessionLog(sessionsPath);
  const stats = new StatsService(sessions);
  const notifier = new NotificationBridge(
    { get: () => timer?.currentSettings() ?? DEFAULT_SETTINGS },
    () => {
      try {
        app.focus({ steal: true });
      } catch (error) {
        console.error(`[pomobar] focus failed: ${String(error)}`);
      }
      showWindow(true);
    },
  );

  const viewPlayer = new YouTubeViewPlayer({
    getWindow: () => getMainWindow(),
    onStatus: (status) => broadcast(IPC.evtPlayerStatus, status),
    log: (message) => console.error(`[pomobar] ${message}`),
  });
  player = viewPlayer;

  dnd = new DndBridge(
    { get: () => timer?.currentSettings() ?? DEFAULT_SETTINGS },
    (message) => console.error(`[pomobar] ${message}`),
  );

  const service = new TimerService({
    clock,
    stateStore,
    settingsStore,
    sessions,
    notifier,
    player: viewPlayer,
    dnd,
    onChange: (state) => handleStateChange(state),
    onCompleted: (session) => {
      if (session.phase !== "focus") return;
      void stats
        .summary(Date.now())
        .then((summary) => broadcast(IPC.evtStats, summary))
        .catch((error: unknown) => {
          console.error(`[pomobar] stats broadcast failed: ${String(error)}`);
        });
    },
    log: (message) => console.error(`[pomobar] ${message}`),
  });
  timer = service;

  await service.hydrate();

  createMainWindow();
  Menu.setApplicationMenu(createApplicationMenu(process.platform === "darwin"));

  trayController = createTray({
    getState: () => service.snapshot(),
    getSettings: () => service.currentSettings(),
    isMiniVisible: () => {
      const mini = getMiniWindow();
      return mini !== null && mini.isVisible();
    },
    onTimerToggle: () => {
      void service.toggle();
    },
    onSkip: () => {
      void service.skip();
    },
    onReset: () => {
      void service.reset();
    },
    onShow: () => showWindow(true),
    onWindowToggle: () => toggleMainWindow(),
    onNavigate: (route) => navigate(route),
    onToggleMini: () => {
      void toggleMini();
    },
    onQuit: () => quit(),
  });

  const registered = globalShortcut.register(TOGGLE_SHORTCUT, () => {
    toggleMainWindow();
  });
  const registration = shortcutRegistration(TOGGLE_SHORTCUT, registered);
  if (!registration.registered) {
    console.error(
      `[pomobar] global shortcut ${registration.accelerator} was not registered`,
    );
  }

  applyLoginItem(service.currentSettings());

  registerIpcHandlers({
    timer: service,
    stats,
    player: viewPlayer,
    dnd,
    videoMeta: createVideoMetaService(),
    isFirstRun: () => firstRun,
    toggleShortcut: TOGGLE_SHORTCUT,
    getMainWindow,
    getMiniWindow,
    hideWindow,
    showWindow: () => showWindow(true),
    setExpanded,
    toggleMini,
    closeMini: () => closeMiniWindow(),
    quit,
    applySettings,
    broadcast,
  });

  lastMenuKey = menuKeyFor(service.snapshot());
  trayController.refresh();
  trayController.rebuild();

  tickTimer = setInterval(() => {
    void service
      .tick()
      .then(() => {
        trayController?.refresh();
      })
      .catch((error: unknown) => {
        console.error(`[pomobar] tick failed: ${String(error)}`);
      });
  }, 250);

  const onResume = (): void => {
    void service
      .tick()
      .then(() => {
        trayController?.refresh();
      })
      .catch((error: unknown) => {
        console.error(`[pomobar] resume tick failed: ${String(error)}`);
      });
  };
  powerMonitor.on("resume", onResume);

  cleanup = (): void => {
    if (tickTimer !== null) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    powerMonitor.removeListener("resume", onResume);
    if (preventSuspensionId !== null) {
      try {
        powerSaveBlocker.stop(preventSuspensionId);
      } catch (error) {
        console.error(
          `[pomobar] power save blocker cleanup failed: ${String(error)}`,
        );
      }
      preventSuspensionId = null;
    }
    globalShortcut.unregisterAll();
    try {
      timer?.shutdown();
    } catch (error) {
      console.error(`[pomobar] timer cleanup failed: ${String(error)}`);
    }
    trayController?.destroy();
    trayController = null;
    try {
      player?.destroy();
    } catch (error) {
      console.error(`[pomobar] player cleanup failed: ${String(error)}`);
    }
    player = null;
    cleanup = (): void => undefined;
  };

  if (firstRun) {
    showWindow(false);
  }
}

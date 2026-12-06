import path from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow, app, screen } from "electron";
import type { BrowserWindowConstructorOptions, WebPreferences } from "electron";
import { popoverBounds } from "./window-position";
import type { Rect } from "./window-position";

declare global {
  namespace Electron {
    interface App {
      isQuitting?: boolean;
    }
  }
}

const moduleDir = path.dirname(fileURLToPath(import.meta.url));

const MAIN_WIDTH = 384;
const MAIN_HEIGHT = 660;
const MINI_WIDTH = 208;
const MINI_HEIGHT = 84;
const MINI_MARGIN = 24;

let mainWindow: BrowserWindow | null = null;
let miniWindow: BrowserWindow | null = null;
let trayBoundsProvider: (() => Rect | null) | null = null;

/** Lets the tray module feed live tray bounds into window positioning. */
export function setTrayBoundsProvider(provider: (() => Rect | null) | null): void {
  trayBoundsProvider = provider;
}

function webPreferences(): WebPreferences {
  return {
    preload: path.join(moduleDir, "../preload/index.mjs"),
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: false,
    backgroundThrottling: false,
    autoplayPolicy: "no-user-gesture-required",
  };
}

function loadRenderer(win: BrowserWindow, hash?: string): void {
  const devUrl = process.env["ELECTRON_RENDERER_URL"];
  if (typeof devUrl === "string" && devUrl !== "") {
    void win.loadURL(hash === undefined ? devUrl : `${devUrl}#${hash}`);
    return;
  }

  const file = path.join(moduleDir, "../renderer/index.html");
  if (hash === undefined) {
    void win.loadFile(file);
  } else {
    void win.loadFile(file, { hash });
  }
}

function macWindowChrome(): BrowserWindowConstructorOptions {
  if (process.platform !== "darwin") {
    return { backgroundColor: "#1c1c1e" };
  }

  return {
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 12, y: 14 },
    vibrancy: "under-window",
    visualEffectState: "active",
    backgroundColor: "#00000000",
    transparent: false,
  };
}

export function createMainWindow(): BrowserWindow {
  if (mainWindow !== null && !mainWindow.isDestroyed()) return mainWindow;

  const win = new BrowserWindow({
    width: MAIN_WIDTH,
    height: MAIN_HEIGHT,
    minWidth: 360,
    minHeight: 560,
    show: false,
    resizable: true,
    fullscreenable: false,
    maximizable: false,
    title: "Pomobar",
    ...macWindowChrome(),
    webPreferences: webPreferences(),
  });

  mainWindow = win;

  win.on("close", (event) => {
    if (app.isQuitting === true) return;
    event.preventDefault();
    win.hide();
  });

  win.on("closed", () => {
    if (mainWindow === win) mainWindow = null;
  });

  loadRenderer(win);
  return win;
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}

export function hideWindow(): void {
  if (mainWindow !== null && !mainWindow.isDestroyed()) mainWindow.hide();
}

function positionMainWindow(win: BrowserWindow): void {
  const tray = trayBoundsProvider?.() ?? null;
  const bounds = win.getBounds();
  const reference = tray ?? bounds;
  const display = screen.getDisplayMatching(reference);
  const position = popoverBounds({
    workArea: display.workArea,
    tray,
    size: { width: bounds.width, height: bounds.height },
  });
  win.setPosition(position.x, position.y, false);
}

export function showWindow(nearTray = true): void {
  const win = mainWindow;
  if (win === null || win.isDestroyed()) return;

  if (nearTray || trayBoundsProvider !== null) positionMainWindow(win);
  win.show();
  win.focus();
}

export function toggleMainWindow(): void {
  const win = mainWindow;
  if (win === null || win.isDestroyed()) return;

  if (win.isVisible()) {
    win.hide();
    return;
  }
  showWindow(true);
}

export function createMiniWindow(): BrowserWindow {
  if (miniWindow !== null && !miniWindow.isDestroyed()) return miniWindow;

  const win = new BrowserWindow({
    width: MINI_WIDTH,
    height: MINI_HEIGHT,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: true,
    roundedCorners: true,
    show: false,
    movable: true,
    backgroundColor: "#1c1c1e",
    webPreferences: webPreferences(),
  });

  win.setAlwaysOnTop(true, "screen-saver");

  const workArea = screen.getPrimaryDisplay().workArea;
  win.setPosition(
    Math.round(workArea.x + workArea.width - MINI_WIDTH - MINI_MARGIN),
    Math.round(workArea.y + workArea.height - MINI_HEIGHT - MINI_MARGIN),
    false,
  );

  win.on("close", (event) => {
    if (app.isQuitting === true) return;
    event.preventDefault();
    win.hide();
  });

  win.on("closed", () => {
    if (miniWindow === win) miniWindow = null;
  });

  miniWindow = win;
  loadRenderer(win, "/mini");
  return win;
}

export function getMiniWindow(): BrowserWindow | null {
  return miniWindow;
}

export function toggleMiniWindow(): boolean {
  const win = createMiniWindow();
  if (win.isVisible()) {
    win.hide();
    return false;
  }
  win.showInactive();
  return true;
}

export function closeMiniWindow(): void {
  if (miniWindow !== null && !miniWindow.isDestroyed()) miniWindow.hide();
}

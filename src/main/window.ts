import path from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow, app, screen } from "electron";
import type { BrowserWindowConstructorOptions, WebPreferences } from "electron";
import { APP_ORIGIN } from "./app-protocol-paths";
import { expandedBounds, popoverBounds } from "./window-position";
import type { Point, Rect } from "./window-position";

declare global {
  namespace Electron {
    interface App {
      isQuitting?: boolean;
    }
  }
}

const moduleDir = path.dirname(fileURLToPath(import.meta.url));

const MAIN_WIDTH = 384;
/** The compact popover height when the video panel is hidden. */
export const COMPACT_HEIGHT = 660;
/** The taller popover height that fits the 16:9 video panel. */
export const EXPANDED_HEIGHT = 860;
const MAIN_HEIGHT = COMPACT_HEIGHT;
const MINI_WIDTH = 208;
const MINI_HEIGHT = 84;
const MINI_MARGIN = 24;

let mainWindow: BrowserWindow | null = null;
let miniWindow: BrowserWindow | null = null;
let expanded = false;
let miniPosition: Point | null = null;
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
  const fallback = (): void => {
    if (hash === undefined) {
      void win.loadFile(file);
    } else {
      void win.loadFile(file, { hash });
    }
  };

  const onFailLoad = (
    _event: Electron.Event,
    errorCode: number,
    errorDescription: string,
    _validatedUrl: string,
    isMainFrame: boolean,
  ): void => {
    if (!isMainFrame || errorCode === -3) return;
    win.webContents.removeListener("did-fail-load", onFailLoad);
    console.error(
      `[pomobar] app:// load failed (${errorCode} ${errorDescription}); falling back to loadFile`,
    );
    fallback();
  };
  win.webContents.on("did-fail-load", onFailLoad);

  const hashSuffix = hash === undefined ? "" : `#${hash}`;
  void win.loadURL(`${APP_ORIGIN}/index.html${hashSuffix}`);
}

function macWindowChrome(): BrowserWindowConstructorOptions {
  if (process.platform !== "darwin") {
    return { backgroundColor: "#1c1c1e" };
  }

  return {
    titleBarStyle: "hiddenInset",
    trafficLightPosition: { x: 12, y: 14 },
    backgroundColor: "#141416",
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
  // An explicit opaque colour avoids a white flash while resizing.
  win.setBackgroundColor("#141416");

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

/**
 * Grows the main popover while the video panel is open and shrinks it back
 * afterwards. The mini window is never resized.
 */
export function setExpanded(value: boolean): void {
  expanded = value;
  const win = mainWindow;
  if (win === null || win.isDestroyed()) return;

  const current = win.getBounds();
  const display = screen.getDisplayMatching(current);
  const next = expandedBounds({
    current,
    workArea: display.workArea,
    desiredHeight: value ? EXPANDED_HEIGHT : COMPACT_HEIGHT,
  });
  win.setBounds(next, false);
}

export function getExpanded(): boolean {
  return expanded;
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

  if (process.platform === "darwin") {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  // "floating" keeps the mini timer above normal windows without blocking the
  // user from reaching everything else the way "screen-saver" does.
  win.setAlwaysOnTop(true, "floating");

  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const position =
    miniPosition === null
      ? defaultMiniPosition(display.workArea)
      : clampMiniPosition(miniPosition, display.workArea);
  miniPosition = position;
  win.setPosition(position.x, position.y, false);

  win.on("moved", () => {
    const bounds = win.getBounds();
    miniPosition = { x: bounds.x, y: bounds.y };
  });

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

function defaultMiniPosition(workArea: Rect): Point {
  return {
    x: Math.round(workArea.x + workArea.width - MINI_WIDTH - MINI_MARGIN),
    y: Math.round(workArea.y + workArea.height - MINI_HEIGHT - MINI_MARGIN),
  };
}

function clampMiniPosition(position: Point, workArea: Rect): Point {
  const maxX = workArea.x + workArea.width - MINI_WIDTH;
  const maxY = workArea.y + workArea.height - MINI_HEIGHT;
  return {
    x: Math.round(Math.max(workArea.x, Math.min(maxX, position.x))),
    y: Math.round(Math.max(workArea.y, Math.min(maxY, position.y))),
  };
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
  if (miniPosition !== null) {
    const bounds = win.getBounds();
    const display = screen.getDisplayNearestPoint({
      x: bounds.x + Math.round(bounds.width / 2),
      y: bounds.y + Math.round(bounds.height / 2),
    });
    const clamped = clampMiniPosition(miniPosition, display.workArea);
    miniPosition = clamped;
    win.setPosition(clamped.x, clamped.y, false);
  }
  win.showInactive();
  return true;
}

export function closeMiniWindow(): void {
  if (miniWindow !== null && !miniWindow.isDestroyed()) miniWindow.hide();
}

import { Menu, Tray, nativeImage } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import { formatRemaining, getRemainingMs } from "@domain/index";
import type { Settings, TimerSnapshot } from "@domain/index";
import type { Route } from "@shared/ipc";
import { buildAppMenu, buildTrayMenu } from "./menu-template";
import type { MenuItemSpec } from "./menu-template";
import { resourcesPath } from "./paths";
import { setTrayBoundsProvider } from "./window";

export interface TrayActions {
  getState(): TimerSnapshot;
  getSettings(): Settings;
  isMiniVisible(): boolean;
  onTimerToggle(): void;
  onSkip(): void;
  onReset(): void;
  onShow(): void;
  onWindowToggle(): void;
  onNavigate(route: Route): void;
  onToggleMini(): void;
  onQuit(): void;
}

export interface TrayController {
  readonly tray: Tray;
  refresh(): void;
  rebuild(): void;
  destroy(): void;
}

export function createTray(actions: TrayActions): TrayController {
  const image = nativeImage.createFromPath(resourcesPath("trayTemplate.png"));
  if (process.platform === "darwin") image.setTemplateImage(true);

  const tray = new Tray(image);
  tray.setToolTip("Pomobar");
  setTrayBoundsProvider(() => tray.getBounds());

  const dispatch = (id: string): void => {
    switch (id) {
      case "toggle":
        actions.onTimerToggle();
        break;
      case "skip":
        actions.onSkip();
        break;
      case "reset":
        actions.onReset();
        break;
      case "show":
        actions.onShow();
        break;
      case "stats":
        actions.onNavigate("stats");
        break;
      case "settings":
        actions.onNavigate("settings");
        break;
      case "mini":
        actions.onToggleMini();
        break;
      case "quit":
        actions.onQuit();
        break;
      default:
        break;
    }
  };

  const toMenuItem = (spec: MenuItemSpec): MenuItemConstructorOptions => {
    if (spec.type === "separator") return { type: "separator" };

    const item: MenuItemConstructorOptions = {
      id: spec.id,
      label: spec.label,
      click: () => dispatch(spec.id),
    };
    if (spec.type !== undefined) item.type = spec.type;
    if (spec.enabled !== undefined) item.enabled = spec.enabled;
    if (spec.checked !== undefined) item.checked = spec.checked;
    if (spec.accelerator !== undefined) item.accelerator = spec.accelerator;
    return item;
  };

  const refresh = (): void => {
    if (process.platform !== "darwin") return;
    const settings = actions.getSettings();
    if (!settings.showTrayTime) {
      tray.setTitle("");
      return;
    }
    tray.setTitle(
      ` ${formatRemaining(getRemainingMs(actions.getState(), Date.now()))}`,
    );
  };

  let menu: Menu | null = null;

  const rebuild = (): void => {
    const template = buildTrayMenu(actions.getState(), {
      miniVisible: actions.isMiniVisible(),
      isMac: process.platform === "darwin",
    });
    menu = Menu.buildFromTemplate(template.map(toMenuItem));
  };

  const popUp = (): void => {
    if (menu !== null) tray.popUpContextMenu(menu);
  };

  tray.on("click", () => {
    if (process.platform === "darwin") actions.onWindowToggle();
    else popUp();
  });
  tray.on("right-click", () => popUp());

  refresh();
  rebuild();

  return {
    tray,
    refresh,
    rebuild,
    destroy: () => {
      setTrayBoundsProvider(null);
      tray.destroy();
    },
  };
}

/** Converts the pure application-menu description into an Electron Menu. */
export function createApplicationMenu(isMac: boolean): Menu {
  const template: MenuItemConstructorOptions[] = buildAppMenu(isMac).map(
    (section) => ({
      label: section.label,
      submenu: section.items.map((item): MenuItemConstructorOptions => {
        if (item.type === "separator") return { type: "separator" };

        const entry: MenuItemConstructorOptions = { label: item.label };
        if (item.role !== undefined) entry.role = item.role;
        if (item.accelerator !== undefined) entry.accelerator = item.accelerator;
        return entry;
      }),
    }),
  );

  return Menu.buildFromTemplate(template);
}

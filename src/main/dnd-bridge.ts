import { spawn } from "node:child_process";
import type { DndPort } from "@application/ports";
import type { Settings } from "@domain/index";
import { dndArgv } from "./dnd";

export interface DndSettingsProvider {
  get(): Pick<Settings, "dndShortcutName">;
}

/**
 * Runs the user's macOS Shortcut (via `/usr/bin/shortcuts`) to toggle Do Not
 * Disturb. The shortcut is documented as a *toggle*: enable and disable both
 * run it, because the Shortcut itself flips state.
 */
export class DndBridge implements DndPort {
  constructor(
    private readonly settingsProvider: DndSettingsProvider,
    private readonly log: (message: string) => void = () => undefined,
  ) {}

  enable(): void {
    this.runShortcut("enable");
  }

  disable(): void {
    this.runShortcut("disable");
  }

  private runShortcut(action: string): void {
    if (process.platform !== "darwin") return;

    const shortcutName = this.settingsProvider.get().dndShortcutName;
    const argv = dndArgv(shortcutName);
    if (argv === null) return;

    try {
      const child = spawn("/usr/bin/shortcuts", argv, {
        detached: true,
        stdio: "ignore",
      });
      child.on("error", (error: Error) => {
        this.log(`dnd ${action} failed: ${error.message}`);
      });
      child.unref();
    } catch (error) {
      this.log(`dnd ${action} failed: ${String(error)}`);
    }
  }
}

import type { WebContents } from "electron";
import type { PlayerPort } from "@application/ports";
import type { YouTubeLink } from "@domain/index";
import { IPC } from "@shared/ipc";
import type { PlayerCommand, PlayerStatus } from "@shared/ipc";

/**
 * Forwards player commands to the renderer that owns the YouTube iframe.
 * Every send is best-effort: the window may be gone or still loading.
 */
export class PlayerBridge implements PlayerPort {
  private status: PlayerStatus = "idle";

  constructor(private readonly getTarget: () => WebContents | null) {}

  play(_link?: YouTubeLink): void {
    this.send({ type: "play" });
  }

  pause(): void {
    this.send({ type: "pause" });
  }

  stop(): void {
    this.send({ type: "stop" });
  }

  reportStatus(status: PlayerStatus): void {
    this.status = status;
  }

  lastStatus(): PlayerStatus {
    return this.status;
  }

  private send(command: PlayerCommand): void {
    const target = this.getTarget();
    if (target === null || target.isDestroyed()) return;

    try {
      target.send(IPC.playerCommand, command);
    } catch (error) {
      console.error(`[pomobar] player command failed: ${String(error)}`);
    }
  }
}

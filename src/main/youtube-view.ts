import { WebContentsView } from "electron";
import type { BrowserWindow } from "electron";
import type { PlayerPort } from "@application/ports";
import type { YouTubeLink } from "@domain/index";
import type { PlayerStatus } from "@shared/ipc";
import {
  DEFAULT_VIEW_BOUNDS,
  clampBounds,
  statusForEvent,
  watchUrl,
} from "./youtube-view-helpers";
import type { PlayerRect } from "./youtube-view-helpers";

interface YouTubeViewPlayerDeps {
  getWindow: () => BrowserWindow | null;
  onStatus: (status: PlayerStatus) => void;
  log: (message: string) => void;
}

interface PageScriptResult {
  found: boolean;
  playing: boolean;
}

const PARTITION = "persist:pomobar-youtube";

/**
 * Plays the real YouTube watch page in a WebContentsView owned by the main
 * process. Embed restrictions and cross-origin iframe gesture rules no longer
 * apply, and the persisted partition keeps a sign-in across restarts.
 */
export class YouTubeViewPlayer implements PlayerPort {
  private view: WebContentsView | null = null;
  private attachedWindow: BrowserWindow | null = null;
  private bounds: PlayerRect = { ...DEFAULT_VIEW_BOUNDS };
  private visible = false;
  private currentVideoId: string | null = null;
  private paused = true;
  private lastStatus: PlayerStatus = "idle";

  constructor(private readonly deps: YouTubeViewPlayerDeps) {}

  play(link: YouTubeLink): void {
    const view = this.ensureView();
    if (view === null) {
      this.deps.log("no main window for the YouTube view");
      return;
    }

    // Resuming the same video avoids a reload (and the reload flash).
    if (
      this.currentVideoId === link.videoId &&
      this.paused &&
      this.lastStatus !== "error"
    ) {
      this.paused = false;
      this.execute(
        "document.querySelector('video')?.play().catch(() => {})",
      );
      return;
    }

    this.currentVideoId = link.videoId;
    this.paused = false;
    this.emit("loading");
    void view.webContents.loadURL(watchUrl(link)).catch((error: unknown) => {
      this.deps.log(`youtube load failed: ${String(error)}`);
    });
  }

  pause(): void {
    this.paused = true;
    this.execute("document.querySelector('video')?.pause()");
  }

  stop(): void {
    this.paused = true;
    this.currentVideoId = null;
    this.execute("document.querySelector('video')?.pause()");
    const view = this.view;
    if (view !== null) {
      void view.webContents.loadURL("about:blank").catch(() => undefined);
    }
    this.emit("idle");
  }

  setVisible(visible: boolean): void {
    this.visible = visible;
    this.applyBounds();
  }

  setBounds(rect: PlayerRect): void {
    const window = this.deps.getWindow();
    const size =
      window !== null && !window.isDestroyed()
        ? window.getContentBounds()
        : { width: rect.x + rect.width, height: rect.y + rect.height };
    this.bounds = clampBounds(rect, size);
    this.applyBounds();
  }

  destroy(): void {
    const view = this.view;
    const window = this.attachedWindow;
    this.view = null;
    this.attachedWindow = null;
    if (view === null) return;
    if (window !== null && !window.isDestroyed()) {
      try {
        window.contentView.removeChildView(view);
      } catch {
        /* the window may already be gone */
      }
    }
    try {
      view.webContents.close();
    } catch (error) {
      this.deps.log(`youtube view close failed: ${String(error)}`);
    }
  }

  private ensureView(): WebContentsView | null {
    const window = this.deps.getWindow();
    if (window === null || window.isDestroyed()) return null;

    if (this.view !== null && this.view.webContents.isDestroyed()) {
      this.view = null;
      this.attachedWindow = null;
    }

    if (this.view === null) {
      const view = new WebContentsView({
        webPreferences: {
          partition: PARTITION,
          backgroundThrottling: false,
          autoplayPolicy: "no-user-gesture-required",
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
        },
      });
      view.setBackgroundColor("#000000");
      view.setBounds(this.visible ? this.bounds : { ...DEFAULT_VIEW_BOUNDS });
      this.wire(view);
      this.view = view;
    }

    if (this.attachedWindow !== window) {
      const previous = this.attachedWindow;
      if (previous !== null && !previous.isDestroyed()) {
        try {
          previous.contentView.removeChildView(this.view);
        } catch {
          /* already detached */
        }
      }
      window.contentView.addChildView(this.view);
      this.attachedWindow = window;
      this.applyBounds();
    }

    return this.view;
  }

  private wire(view: WebContentsView): void {
    const contents = view.webContents;

    contents.on("did-start-loading", () => {
      // Ignore about:blank navigations after stop(); they are not playback.
      if (this.currentVideoId === null) return;
      this.emit("loading");
    });
    contents.on("media-started-playing", () => {
      this.paused = false;
      this.emit("playing");
    });
    contents.on("media-paused", () => {
      this.emit("paused");
    });
    contents.on(
      "did-fail-load",
      (
        _event,
        errorCode: number,
        errorDescription: string,
        _url: string,
        isMainFrame: boolean,
      ) => {
        // -3 is a user-aborted load (our own navigation), not a failure.
        if (!isMainFrame || errorCode === -3) return;
        this.deps.log(
          `youtube did-fail-load: ${String(errorCode)} ${errorDescription}`,
        );
        this.emit("error");
      },
    );

    const inject = (): void => {
      if (this.currentVideoId === null) return;
      void this.injectPageScript();
    };
    contents.on("did-finish-load", inject);
    contents.on("did-navigate-in-page", inject);
  }

  private applyBounds(): void {
    const view = this.view;
    if (view === null) return;
    try {
      view.setBounds(this.visible ? this.bounds : { ...DEFAULT_VIEW_BOUNDS });
    } catch (error) {
      this.deps.log(`youtube setBounds failed: ${String(error)}`);
    }
  }

  private execute(code: string): void {
    const view = this.view;
    if (view === null || view.webContents.isDestroyed()) return;
    void view.webContents
      .executeJavaScript(code, true)
      .catch(() => undefined);
  }

  private async injectPageScript(): Promise<void> {
    const view = this.view;
    if (view === null || view.webContents.isDestroyed()) return;
    try {
      const result = (await view.webContents.executeJavaScript(
        PAGE_SCRIPT,
        true,
      )) as PageScriptResult | null;
      this.deps.log(
        `youtube page ${result?.found === true ? "found" : "missing"} video, ${
          result?.playing === true ? "playing" : "not playing yet"
        }`,
      );
    } catch (error) {
      this.deps.log(`youtube page script failed: ${String(error)}`);
    }
  }

  private emit(status: PlayerStatus): void {
    if (status === this.lastStatus) return;
    this.lastStatus = status;
    this.deps.onStatus(status);
  }
}

/**
 * Runs inside the YouTube page: dismisses the consent interstitial, unmutes
 * and loops the <video>, then retries while YouTube hydrates. The observer
 * re-applies the settings if the SPA navigation swaps the video element.
 */
const PAGE_SCRIPT = `(() => {
  const findVideo = () => document.querySelector("video");
  const dismissConsent = () => {
    try {
      const box = document.querySelector(
        'ytd-consent-bump-v2-lightbox, form[action*="consent"]',
      );
      if (!box) return;
      const buttons = Array.from(box.querySelectorAll("button"));
      const accept = buttons.find((button) =>
        /accept all|accept/i.test(button.textContent || ""),
      );
      if (accept) accept.click();
    } catch (_) {}
  };
  const apply = () => {
    const video = findVideo();
    if (!video) return false;
    video.loop = true;
    video.muted = false;
    video.play().catch(() => {});
    return true;
  };
  let observer = null;
  const observe = () => {
    if (observer || !document.body) return;
    observer = new MutationObserver(() => {
      dismissConsent();
      apply();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  };
  let tries = 0;
  const tick = () => {
    dismissConsent();
    const found = apply();
    observe();
    tries += 1;
    const video = findVideo();
    if (found && video && !video.paused) return;
    if (tries * 500 < 15000) setTimeout(tick, 500);
  };
  tick();
  const video = findVideo();
  return { found: video !== null, playing: video ? !video.paused : false };
})()`;

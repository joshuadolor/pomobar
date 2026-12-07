import { WebContentsView, shell } from "electron";
import type { BrowserWindow, Session } from "electron";
import type { PlayerPort } from "@application/ports";
import type { YouTubeLink } from "@domain/index";
import type { PlayerStatus } from "@shared/ipc";
import {
  DEFAULT_VIEW_BOUNDS,
  clampBounds,
  isAllowedYouTubeUrl,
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
  adShowing?: boolean;
}

const PARTITION = "persist:pomobar-youtube";

/**
 * Only ever deny permissions on sessions we own. A module-level set makes the
 * handler installation idempotent without clobbering another handler.
 */
const hardenedSessions = new WeakSet<Session>();

function hardenSession(session: Session): void {
  if (hardenedSessions.has(session)) return;
  hardenedSessions.add(session);
  session.setPermissionRequestHandler((_wc, _permission, callback) => {
    callback(false);
  });
}

function openExternal(url: string): void {
  // Never hand non-web schemes to the OS handler.
  if (!/^https:/i.test(url)) return;
  void shell.openExternal(url).catch(() => undefined);
}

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

    // stop() loads about:blank, so the id still matching does not mean the page
    // is there. Resuming is only safe when a real page is loaded.
    const url = view.webContents.getURL();
    const blank = url === "" || url === "about:blank";

    // Resuming the same video avoids a reload (and the reload flash).
    if (
      !blank &&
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
      hardenSession(view.webContents.session);
      this.wire(view);
      this.view = view;
    }

    // getWindow() can return a freshly created main window after the old one
    // was closed. Re-attach the existing view instead of building a second one,
    // so exactly one YouTube view exists per app session.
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

    // Contain the live site: popups go to the real browser and any navigation
    // outside YouTube's own domains is blocked in-app.
    contents.setWindowOpenHandler(({ url }) => {
      openExternal(url);
      return { action: "deny" };
    });
    contents.on("will-navigate", (event, url) => {
      if (isAllowedYouTubeUrl(url)) return;
      event.preventDefault();
      openExternal(url);
    });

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
 * and loops the <video>, then retries while YouTube hydrates. Ads reuse the
 * same <video> element, so while an ad is on screen the element is left alone;
 * once the ad ends the content settings are re-applied.
 */
const PAGE_SCRIPT = `(() => {
  const CONSENT_PATTERNS = [/accept all/i, /\\baccepter tout\\b/i, /\\baceptar todo\\b/i, /\\balle akzeptieren\\b/i, /accetta tutto/i, /aceitar tudo/i, /\\btout accepter\\b/i];
  const isConsentPage = () =>
    /before you continue/i.test(document.body?.innerText?.slice(0, 4000) ?? "") ||
    !!document.querySelector("ytd-consent-bump-v2-lightbox, form[action*='consent']");
  let consentClickedAt = 0;
  const dismissConsent = () => {
    if (!isConsentPage()) return false;
    const candidates = Array.from(document.querySelectorAll("button, tp-yt-paper-button, a[role='button']"));
    for (const label of CONSENT_PATTERNS) {
      const button = candidates.find((el) => {
        const text = (el.textContent ?? "") + " " + (el.getAttribute?.("aria-label") ?? "");
        return label.test(text.trim()) && el.offsetParent !== null;
      });
      if (button) {
        button.click();
        consentClickedAt = Date.now();
        return true;
      }
    }
    return false;
  };
  const findVideo = () => document.querySelector("video");
  const isAdShowing = () =>
    !!document.querySelector("#movie_player.ad-showing, .ad-showing, .ytp-ad-player-overlay");
  const apply = () => {
    const video = findVideo();
    if (!video) return false;
    // A pre-roll ad shares the <video>: looping or forcing play here would
    // trap the user on the ad, so leave the element untouched.
    if (isAdShowing()) return true;
    video.loop = true;
    video.muted = false;
    const attempt = video.play();
    if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
    return true;
  };
  const watched = new WeakSet();
  const watchVideo = () => {
    const video = findVideo();
    if (!video || watched.has(video)) return;
    watched.add(video);
    // Ad overlays mount and unmount inside the page; re-apply once the ad ends.
    video.addEventListener("playing", () => { if (!isAdShowing()) apply(); });
    video.addEventListener("ended", () => { if (!isAdShowing()) apply(); });
  };
  let observer = null;
  const observe = () => {
    if (observer || !document.body) return;
    observer = new MutationObserver(() => {
      dismissConsent();
      apply();
      watchVideo();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  };
  const startedAt = Date.now();
  const tick = () => {
    dismissConsent();
    // The consent dialog re-renders once after a click, so give it time before
    // the next play attempt instead of fighting it.
    if (Date.now() - consentClickedAt >= 1500) apply();
    watchVideo();
    observe();
    const video = findVideo();
    const done = !!video && !video.paused && !isAdShowing();
    if (done || Date.now() - startedAt >= 30000) return;
    setTimeout(tick, 1000);
  };
  tick();
  const video = findVideo();
  return {
    found: video !== null,
    playing: video !== null && !video.paused,
    adShowing: isAdShowing(),
  };
})()`;

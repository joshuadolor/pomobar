import { youtubeOrigin } from "./view";

/* Minimal typings for the parts of the YouTube IFrame API we use. */
export interface YouTubePlayer {
  playVideo(): void;
  pauseVideo(): void;
  loadVideoById(options: { videoId: string; startSeconds?: number }): void;
  seekTo(seconds: number, allowSeekAhead: boolean): void;
  setVolume(volume: number): void;
  destroy(): void;
}

export interface YouTubePlayerEvent {
  target: YouTubePlayer;
  data: number;
}

interface YouTubePlayerOptions {
  videoId?: string;
  playerVars?: Record<string, string | number>;
  events?: {
    onReady?: (event: YouTubePlayerEvent) => void;
    onStateChange?: (event: YouTubePlayerEvent) => void;
    onError?: (event: YouTubePlayerEvent) => void;
  };
}

interface YouTubeNamespace {
  Player: new (elementId: string, options: YouTubePlayerOptions) => YouTubePlayer;
  PlayerState: {
    ENDED: number;
    PLAYING: number;
    PAUSED: number;
    BUFFERING: number;
    CUED: number;
  };
}

declare global {
  interface Window {
    YT?: YouTubeNamespace;
    onYouTubeIframeAPIReady?: () => void;
    pomobarMock?: boolean;
  }
}

export const PLAYER_ELEMENT_ID = "yt-player";

let apiPromise: Promise<void> | null = null;

/** Loads the IFrame API exactly once and resolves when YT is ready. */
export function loadYouTubeApi(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("No browser environment for YouTube."));
  }
  if (window.YT?.Player !== undefined) return Promise.resolve();
  if (apiPromise !== null) return apiPromise;

  apiPromise = new Promise<void>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      resolve();
    };

    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://www.youtube.com/iframe_api"]',
    );
    if (existing !== null) return;

    const script = document.createElement("script");
    script.src = "https://www.youtube.com/iframe_api";
    script.async = true;
    script.onerror = () => {
      apiPromise = null;
      reject(new Error("Failed to load the YouTube IFrame API."));
    };
    document.head.appendChild(script);
  });

  return apiPromise;
}

export function createPlayer(
  videoId: string,
  startSeconds: number,
  handlers: {
    onReady: (player: YouTubePlayer) => void;
    onStateChange: (data: number) => void;
    onError: (code: number) => void;
  },
): YouTubePlayer | null {
  const YT = window.YT;
  if (YT?.Player === undefined) return null;
  // The IFrame API replaces the container element in place. Without one it
  // throws (and the mini window never renders it), so bail out cleanly.
  if (document.getElementById(PLAYER_ELEMENT_ID) === null) return null;

  const playerVars: Record<string, string | number> = {
    controls: 0,
    disablekb: 1,
    modestbranding: 1,
    rel: 0,
    playsinline: 1,
    start: Math.max(0, Math.round(startSeconds)),
  };

  // file:// renders an origin of "null"; omit the key rather than break the
  // API handshake.
  const origin = youtubeOrigin(window.location);
  if (origin !== null) playerVars.origin = origin;

  return new YT.Player(PLAYER_ELEMENT_ID, {
    videoId,
    playerVars,
    events: {
      onReady: (event) => handlers.onReady(event.target),
      onStateChange: (event) => handlers.onStateChange(event.data),
      onError: (event) => handlers.onError(event.data),
    },
  });
}

export interface PlayerErrorInfo {
  code: number;
  message: string;
}

const ERROR_MESSAGES: Record<number, string> = {
  2: "That video id is not valid.",
  5: "The YouTube player could not start in this window.",
  100: "That video is unavailable or private.",
  101: "The owner does not allow this video to be embedded.",
  150: "The owner does not allow this video to be embedded.",
};

export function playerErrorFor(code: number): PlayerErrorInfo {
  return {
    code,
    message: ERROR_MESSAGES[code] ?? "YouTube could not play this video.",
  };
}

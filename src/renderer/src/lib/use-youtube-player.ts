import { useEffect, useRef, useState } from "react";
import type { PlayerStatus } from "@shared/ipc";
import {
  createPlayer,
  loadYouTubeApi,
  playerErrorFor,
} from "./player";
import type { PlayerErrorInfo, YouTubePlayer } from "./player";
import {
  PLAYER_READY_TIMEOUT_MS,
  shouldFallBack,
  type PlayerMode,
} from "./view";

interface Options {
  videoId: string | null;
  startSeconds: number;
  intent: boolean;
  active: boolean;
  onStatus: (status: PlayerStatus) => void;
  onError: (error: PlayerErrorInfo | null) => void;
}

interface PlayerModeState {
  mode: PlayerMode;
}

/**
 * Owns the single YT.Player instance and keeps it in sync with the timer:
 * focus + running -> play, anything else -> pause. The window is hidden
 * rather than closed, so playback must survive visibility changes.
 *
 * If the IFrame API never fires onReady within PLAYER_READY_TIMEOUT_MS (the
 * usual symptom behind a file:// origin), `mode` becomes "direct" and the
 * view renders a plain embed iframe instead.
 */
export function useYouTubePlayer(options: Options): PlayerModeState {
  const playerRef = useRef<YouTubePlayer | null>(null);
  const currentVideoRef = useRef<string | null>(null);
  const readyRef = useRef(false);
  const [mode, setMode] = useState<PlayerMode>("idle");

  const latest = useRef(options);
  latest.current = options;

  const mock = typeof window !== "undefined" && window.pomobarMock === true;

  // `active === false` is a hard gate: this window must not own a player.
  // Drop any instance left over from a previous active window and stay idle.
  useEffect(() => {
    if (options.active) return;
    const instance = playerRef.current;
    playerRef.current = null;
    readyRef.current = false;
    currentVideoRef.current = null;
    if (instance !== null) {
      try {
        instance.destroy();
      } catch {
        /* the iframe may already be gone */
      }
    }
    setMode("idle");
  }, [options.active]);

  // In the browser mock there is no real player; keep the status believable.
  useEffect(() => {
    if (!mock || !options.active) return;
    setMode("idle");
    latest.current.onError(null);
    latest.current.onStatus(options.intent ? "playing" : "paused");
  }, [mock, options.active, options.intent, options.videoId]);

  useEffect(() => {
    if (!options.active) return;
    if (typeof window === "undefined") return;
    if (window.pomobarMock === true) return;
    if (latest.current.videoId === null) {
      setMode("idle");
      return;
    }

    let cancelled = false;
    let fellBack = false;
    let readyTimer: number | undefined;
    let player: YouTubePlayer | null = null;
    readyRef.current = false;
    setMode("api");

    const onStatus = (status: PlayerStatus): void => {
      latest.current.onStatus(status);
    };
    const onError = (error: PlayerErrorInfo): void => {
      latest.current.onError(error);
      onStatus("error");
      window.pomobar?.player.report("error");
    };

    /**
     * Switches to the direct embed. The API object is destroyed so only one
     * audio source can ever play. In direct mode unmounting the iframe is the
     * pause behaviour: focus music loops, so restarting it on resume is fine.
     */
    const fallBackToDirect = (): void => {
      if (cancelled || fellBack || readyRef.current) return;
      if (!shouldFallBack("api", PLAYER_READY_TIMEOUT_MS, readyRef.current)) {
        return;
      }
      fellBack = true;
      const instance = playerRef.current;
      playerRef.current = null;
      player = null;
      currentVideoRef.current = null;
      if (instance !== null) {
        try {
          instance.pauseVideo();
          instance.destroy();
        } catch {
          /* the iframe may already be gone */
        }
      }
      setMode("direct");
      onStatus(latest.current.intent ? "playing" : "paused");
    };

    readyTimer = window.setTimeout(fallBackToDirect, PLAYER_READY_TIMEOUT_MS);

    void loadYouTubeApi()
      .then(() => {
        if (cancelled || fellBack) return;
        const videoId = latest.current.videoId;
        if (videoId === null) return;

        const created = createPlayer(videoId, latest.current.startSeconds, {
          onReady: (instance) => {
            if (cancelled || fellBack) return;
            if (readyTimer !== undefined) window.clearTimeout(readyTimer);
            player = instance;
            playerRef.current = instance;
            readyRef.current = true;
            setMode("api");
            currentVideoRef.current = videoId;
            instance.setVolume(65);
            onStatus("paused");
            if (latest.current.intent) {
              instance.playVideo();
              onStatus("playing");
            }
          },
          onStateChange: (data) => {
            if (cancelled || fellBack) return;
            const YT = window.YT;
            if (YT === undefined) return;
            switch (data) {
              case YT.PlayerState.PLAYING:
                onStatus("playing");
                window.pomobar?.player.report("playing");
                break;
              case YT.PlayerState.PAUSED:
                onStatus("paused");
                window.pomobar?.player.report("paused");
                break;
              case YT.PlayerState.BUFFERING:
                onStatus("loading");
                break;
              case YT.PlayerState.ENDED:
                player?.seekTo(0, true);
                player?.playVideo();
                onStatus("playing");
                break;
              default:
                break;
            }
          },
          onError: (code) => {
            if (cancelled || fellBack) return;
            onError(playerErrorFor(code));
          },
        });

        if (created === null) {
          // No YT namespace: the direct embed is the only remaining option.
          fellBack = false;
          readyRef.current = false;
          fallBackToDirect();
          return;
        }

        player = created;
        playerRef.current = created;
      })
      .catch(() => {
        if (cancelled || fellBack) return;
        // The API script itself failed; a plain embed may still play.
        readyRef.current = false;
        fallBackToDirect();
      });

    return () => {
      cancelled = true;
      readyRef.current = false;
      currentVideoRef.current = null;
      if (readyTimer !== undefined) window.clearTimeout(readyTimer);
      const instance = playerRef.current;
      playerRef.current = null;
      player = null;
      if (instance !== null) {
        try {
          instance.destroy();
        } catch {
          /* the iframe may already be gone */
        }
      }
    };
  }, [options.active, options.videoId]);

  // Direct mode has no status events from a plain iframe: intent is the truth.
  useEffect(() => {
    if (!options.active) return;
    if (mode !== "direct") return;
    latest.current.onStatus(options.intent ? "playing" : "paused");
    window.pomobar?.player.report(options.intent ? "playing" : "paused");
  }, [mode, options.intent]);

  // Keep the video in sync when the saved link changes.
  useEffect(() => {
    latest.current.onError(null);
    const player = playerRef.current;
    if (player === null || !readyRef.current) return;
    const videoId = options.videoId;
    if (videoId === null) {
      player.pauseVideo();
      latest.current.onStatus("idle");
      return;
    }
    if (videoId !== currentVideoRef.current) {
      currentVideoRef.current = videoId;
      player.loadVideoById({
        videoId,
        startSeconds: Math.max(0, Math.round(options.startSeconds)),
      });
      player.setVolume(65);
      if (!latest.current.intent) player.pauseVideo();
    }
  }, [options.videoId, options.startSeconds]);

  // Play/pause intent, derived from timer state + saved link.
  useEffect(() => {
    const player = playerRef.current;
    if (player === null || !readyRef.current) return;
    if (options.intent) {
      if (options.videoId === null) return;
      if (options.videoId !== currentVideoRef.current) {
        currentVideoRef.current = options.videoId;
        player.loadVideoById({
          videoId: options.videoId,
          startSeconds: Math.max(0, Math.round(options.startSeconds)),
        });
        player.setVolume(65);
      }
      player.playVideo();
    } else {
      // Pause (not stop) so resuming continues the same video.
      player.pauseVideo();
    }
  }, [options.intent, options.videoId, options.startSeconds]);

  // Tray/menu player commands act as immediate hints.
  useEffect(() => {
    if (!options.active) return;
    if (typeof window === "undefined") return;
    const api = window.pomobar;
    if (api === undefined) return;

    return api.on.playerCommand((command) => {
      const player = playerRef.current;
      if (player === null || !readyRef.current) return;
      if (command.type === "play") {
        if (currentVideoRef.current !== null) player.playVideo();
      } else if (command.type === "pause") {
        player.pauseVideo();
      } else {
        player.pauseVideo();
        player.seekTo(0, true);
      }
    });
  }, [options.active]);

  return { mode: options.active ? mode : "idle" };
}

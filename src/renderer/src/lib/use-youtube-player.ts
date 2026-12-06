import { useEffect, useRef } from "react";
import type { PlayerStatus } from "@shared/ipc";
import {
  createPlayer,
  loadYouTubeApi,
  playerErrorFor,
} from "./player";
import type { PlayerErrorInfo, YouTubePlayer } from "./player";
interface Options {
  videoId: string | null;
  startSeconds: number;
  intent: boolean;
  active: boolean;
  onStatus: (status: PlayerStatus) => void;
  onError: (error: PlayerErrorInfo | null) => void;
}

/**
 * Owns the single YT.Player instance and keeps it in sync with the timer:
 * focus + running -> play, anything else -> pause. The window is hidden
 * rather than closed, so playback must survive visibility changes.
 */
export function useYouTubePlayer(options: Options): void {
  const playerRef = useRef<YouTubePlayer | null>(null);
  const currentVideoRef = useRef<string | null>(null);
  const readyRef = useRef(false);
  const failedRef = useRef(false);

  const latest = useRef(options);
  latest.current = options;

  const mock = typeof window !== "undefined" && window.pomobarMock === true;

  // In the browser mock there is no real player; keep the status believable.
  useEffect(() => {
    if (!mock) return;
    latest.current.onError(null);
    latest.current.onStatus(options.intent ? "playing" : "paused");
  }, [mock, options.intent, options.videoId]);

  useEffect(() => {
    if (!options.active) return;
    if (typeof window === "undefined") return;
    if (window.pomobarMock === true) return;

    let cancelled = false;
    let player: YouTubePlayer | null = null;
    failedRef.current = false;

    const onStatus = (status: PlayerStatus): void => {
      latest.current.onStatus(status);
    };
    const onError = (error: PlayerErrorInfo): void => {
      latest.current.onError(error);
      onStatus("error");
      window.pomobar?.player.report("error");
    };

    void loadYouTubeApi()
      .then(() => {
        if (cancelled) return;
        const videoId = latest.current.videoId;
        if (videoId === null) return;

        const created = createPlayer(videoId, latest.current.startSeconds, {
          onReady: (instance) => {
            player = instance;
            playerRef.current = instance;
            readyRef.current = true;
            currentVideoRef.current = videoId;
            instance.setVolume(65);
            onStatus("paused");
            if (latest.current.intent) {
              instance.playVideo();
              onStatus("playing");
            }
          },
          onStateChange: (data) => {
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
            onError(playerErrorFor(code));
          },
        });

        if (created === null) {
          failedRef.current = true;
          onError(playerErrorFor(5));
          return;
        }

        player = created;
        playerRef.current = created;
      })
      .catch(() => {
        if (cancelled) return;
        failedRef.current = true;
        onError(playerErrorFor(5));
      });

    return () => {
      cancelled = true;
      readyRef.current = false;
      currentVideoRef.current = null;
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
  }, [options.active, options.videoId !== null]);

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
}

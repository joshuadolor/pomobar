import type { YouTubeLink } from "@domain/index";
import type { PlayerStatus } from "@shared/ipc";

/** Bounds reported by the renderer's placeholder, in CSS/DIP pixels. */
export interface PlayerRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ContentSize {
  width: number;
  height: number;
}

/** Off-screen corner size used while the video panel is collapsed. */
export const DEFAULT_VIEW_BOUNDS: PlayerRect = {
  x: 0,
  y: 0,
  width: 1,
  height: 1,
};

/**
 * Hosts the embedded player is allowed to stay on. YouTube itself includes
 * every subdomain (www, consent, m. and so on); Google sign-in and the
 * no-cookie embed get their own entries. Everything else is external.
 */
const ALLOWED_YOUTUBE_HOSTS = ["youtube.com", "youtube-nocookie.com"];
const ALLOWED_EXACT_HOSTS = ["accounts.google.com"];

/**
 * Whether a URL may be loaded inside the player view. Only HTTPS URLs on
 * YouTube's own (sub)domains, the sign-in flow and the consent domain pass;
 * `javascript:`, `file:`, `app:` and arbitrary hosts are rejected.
 */
export function isAllowedYouTubeUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  const host = parsed.hostname.toLowerCase();
  if (ALLOWED_EXACT_HOSTS.includes(host)) return true;
  return ALLOWED_YOUTUBE_HOSTS.some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`),
  );
}

/**
 * Builds the real YouTube watch URL for a parsed link. The start offset is
 * only emitted when it is positive so a plain video keeps a clean URL.
 */
export function watchUrl(link: YouTubeLink): string {
  const base = `https://www.youtube.com/watch?v=${encodeURIComponent(link.videoId)}`;
  if (link.startSeconds > 0) {
    return `${base}&t=${Math.round(link.startSeconds)}s`;
  }
  return base;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? Math.round(value) : fallback;
}

/**
 * Clamps renderer-reported bounds into the window content area. Values are
 * rounded to integers; NaN and Infinity fall back to a safe minimum, and the
 * view can never be smaller than 1x1.
 */
export function clampBounds(
  rect: PlayerRect,
  contentSize: ContentSize,
): PlayerRect {
  const contentWidth = Math.max(1, finiteOr(contentSize.width, 1));
  const contentHeight = Math.max(1, finiteOr(contentSize.height, 1));

  const x = Math.min(
    Math.max(0, finiteOr(rect.x, 0)),
    Math.max(0, contentWidth - 1),
  );
  const y = Math.min(
    Math.max(0, finiteOr(rect.y, 0)),
    Math.max(0, contentHeight - 1),
  );
  const width = Math.min(contentWidth, Math.max(1, finiteOr(rect.width, 1)));
  const height = Math.min(contentHeight, Math.max(1, finiteOr(rect.height, 1)));

  return { x, y, width, height };
}

const STATUS_BY_EVENT: Record<string, PlayerStatus> = {
  "did-start-loading": "loading",
  "media-started-playing": "playing",
  "media-paused": "paused",
  "did-fail-load": "error",
};

/** Maps a webContents event name to a player status, or null if unrelated. */
export function statusForEvent(name: string): PlayerStatus | null {
  return STATUS_BY_EVENT[name] ?? null;
}

export interface YouTubeLink {
  videoId: string;
  playlistId: string | null;
  startSeconds: number;
  url: string;
}

export const YOUTUBE_URL_EXAMPLE = "https://www.youtube.com/watch?v=jfKfPfyJRdk";

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
  "youtu.be",
]);

function isValidVideoId(value: string | null | undefined): value is string {
  return typeof value === "string" && VIDEO_ID_RE.test(value);
}

function parseStartSeconds(value: string | null): number {
  if (value === null) return 0;
  const input = value.trim().toLowerCase();
  if (input === "") return 0;
  if (/^\d+$/.test(input)) return Math.max(0, Number.parseInt(input, 10));

  const match = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(input);
  if (match === null) return 0;

  const hours = match[1];
  const minutes = match[2];
  const seconds = match[3];
  if (hours === undefined && minutes === undefined && seconds === undefined) return 0;

  const total =
    (hours === undefined ? 0 : Number.parseInt(hours, 10)) * 3600 +
    (minutes === undefined ? 0 : Number.parseInt(minutes, 10)) * 60 +
    (seconds === undefined ? 0 : Number.parseInt(seconds, 10));

  return Number.isFinite(total) ? Math.max(0, total) : 0;
}

function buildLink(
  videoId: string,
  playlistId: string | null,
  startSeconds: number,
): YouTubeLink {
  const params = new URLSearchParams({ v: videoId });
  if (playlistId !== null) params.set("list", playlistId);
  if (startSeconds > 0) params.set("t", String(startSeconds));

  return {
    videoId,
    playlistId,
    startSeconds,
    url: `https://www.youtube.com/watch?${params.toString()}`,
  };
}

export function parseYouTubeInput(input: string): YouTubeLink | null {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  if (trimmed === "") return null;

  // Bare video id.
  if (isValidVideoId(trimmed)) {
    return buildLink(trimmed, null, 0);
  }

  // Allow paste without a scheme, e.g. "youtu.be/abc12345678".
  const candidate = SCHEME_RE.test(trimmed) ? trimmed : `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return null;

  const host = url.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;

  let segments: string[];
  try {
    segments = url.pathname.split("/").filter((part) => part !== "").map(decodeURIComponent);
  } catch {
    return null;
  }

  let videoId: string | null = null;

  if (host === "youtu.be") {
    videoId = segments[0] ?? null;
  } else {
    const head = segments[0];
    if (head === "watch") {
      videoId = url.searchParams.get("v");
    } else if (head === "shorts" || head === "embed" || head === "live") {
      videoId = segments[1] ?? null;
    }
  }

  if (!isValidVideoId(videoId)) return null;

  const list = url.searchParams.get("list");
  const playlistId = list !== null && list.trim() !== "" ? list.trim() : null;
  const startParam = url.searchParams.get("t") ?? url.searchParams.get("start");
  const startSeconds = parseStartSeconds(startParam);

  return buildLink(videoId, playlistId, startSeconds);
}

export function toEmbedUrl(link: YouTubeLink): string {
  let url =
    `https://www.youtube.com/embed/${link.videoId}` +
    "?enablejsapi=1&rel=0&modestbranding=1&playsinline=1";

  if (link.playlistId !== null) {
    url += `&list=${encodeURIComponent(link.playlistId)}`;
  }
  if (link.startSeconds > 0) {
    url += `&start=${link.startSeconds}`;
  }

  return url;
}

export function describeLink(link: YouTubeLink): string {
  if (link.playlistId !== null) {
    return `video ${link.videoId} · playlist ${link.playlistId}`;
  }
  return `youtube.com · video ${link.videoId}`;
}

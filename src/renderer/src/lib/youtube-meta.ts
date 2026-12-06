import type { YouTubeLink } from "@domain/index";

export interface VideoMeta {
  title: string;
  channel: string;
}

const OEMBED_TIMEOUT_MS = 4000;
const cache = new Map<string, VideoMeta>();

interface MockGlobal {
  pomobarMock?: boolean;
}

function isMock(): boolean {
  return (globalThis as MockGlobal).pomobarMock === true;
}

/** Metadata already fetched this session, or null. */
export function cachedVideoMeta(videoId: string): VideoMeta | null {
  return cache.get(videoId) ?? null;
}

/** Clears the session cache. Only used by tests. */
export function clearVideoMetaCache(): void {
  cache.clear();
}

interface OEmbedPayload {
  title?: unknown;
  author_name?: unknown;
}

function parsePayload(value: unknown): VideoMeta | null {
  if (typeof value !== "object" || value === null) return null;
  const payload = value as OEmbedPayload;
  if (typeof payload.title !== "string" || payload.title.trim() === "") {
    return null;
  }
  return {
    title: payload.title.trim(),
    channel:
      typeof payload.author_name === "string" ? payload.author_name.trim() : "",
  };
}

/**
 * Fetches the real video title/channel through YouTube's oEmbed endpoint.
 * Never throws and never blocks the card: callers render a fallback first and
 * swap it in when this resolves. Results are cached per session.
 */
export async function fetchVideoTitle(
  link: YouTubeLink,
  signal?: AbortSignal,
): Promise<VideoMeta | null> {
  const cached = cache.get(link.videoId);
  if (cached !== undefined) return cached;

  // Screenshot/dev bridge: keep the card deterministic and offline.
  if (isMock()) {
    const meta: VideoMeta = {
      title: "lofi hip hop radio 📚 — beats to relax/study to",
      channel: "Lofi Girl",
    };
    cache.set(link.videoId, meta);
    return meta;
  }

  const controller = new AbortController();
  const abort = (): void => controller.abort();
  if (signal?.aborted === true) return null;
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = globalThis.setTimeout(() => controller.abort(), OEMBED_TIMEOUT_MS);

  try {
    const endpoint =
      "https://www.youtube.com/oembed?url=" +
      encodeURIComponent(`https://www.youtube.com/watch?v=${link.videoId}`) +
      "&format=json";
    const response = await fetch(endpoint, { signal: controller.signal });
    if (!response.ok) return null;
    const meta = parsePayload(await response.json());
    if (meta !== null) cache.set(link.videoId, meta);
    return meta;
  } catch {
    return null;
  } finally {
    globalThis.clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

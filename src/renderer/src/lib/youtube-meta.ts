import type { YouTubeLink } from "@domain/index";
import type { PomobarApi, VideoMeta } from "@shared/ipc";

export type { VideoMeta };

const BRIDGE_TIMEOUT_MS = 4500;
const cache = new Map<string, VideoMeta>();

/** Metadata already fetched this session, or null. */
export function cachedVideoMeta(videoId: string): VideoMeta | null {
  return cache.get(videoId) ?? null;
}

/** Clears the session cache. Only used by tests. */
export function clearVideoMetaCache(): void {
  cache.clear();
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

function bridge(): PomobarApi | undefined {
  return (window as unknown as { pomobar?: PomobarApi }).pomobar;
}

function withTimeout<T>(promise: Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(
      () => reject(new Error("video metadata timed out")),
      BRIDGE_TIMEOUT_MS,
    );
    promise.then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        globalThis.clearTimeout(timer);
        reject(error);
      },
    );
  });
}

/**
 * Resolves the real video title/channel through the main process. The renderer
 * never talks to YouTube directly: the main process performs the request and
 * its oEmbed endpoint has no CORS headers, so doing it here would always fail.
 * Never throws and never blocks the card: callers render a fallback first and
 * swap it in when this resolves. Results are cached per session.
 */
export async function fetchVideoTitle(
  link: YouTubeLink,
  signal?: AbortSignal,
): Promise<VideoMeta | null> {
  const cached = cache.get(link.videoId);
  if (cached !== undefined) return cached;
  if (isAborted(signal)) return null;

  const api = bridge();
  if (api === undefined) return null;

  try {
    const meta = await withTimeout(api.youtube.meta(link.videoId));
    if (meta === null || isAborted(signal)) return null;
    cache.set(link.videoId, meta);
    return meta;
  } catch {
    return null;
  }
}

import type { VideoMeta } from "@shared/ipc";
import { isVideoId, oembedUrl, parseOembedPayload } from "./youtube-meta-parse";

export type { VideoMeta };

export interface VideoMetaLookup {
  (videoId: string): Promise<VideoMeta | null>;
}

export interface VideoMetaService {
  lookup: VideoMetaLookup;
  clear(): void;
}

type FetchImpl = (input: string, init?: RequestInit) => Promise<Response>;

export interface VideoMetaServiceOptions {
  fetchImpl?: FetchImpl;
  timeoutMs?: number;
}

const MAX_CACHE_ENTRIES = 100;
const DEFAULT_TIMEOUT_MS = 4000;

/**
 * Electron's net.fetch bypasses CORS because it runs in the main process.
 * Imported lazily so the module (and its tests) never needs Electron.
 */
function electronFetch(): FetchImpl {
  return (input, init) =>
    import("electron").then(({ net }) => net.fetch(input, init));
}

/**
 * Looks up YouTube video metadata through the oEmbed endpoint. Never throws:
 * any failure resolves to null. Successful results are cached for the process
 * lifetime, capped at 100 entries.
 */
export function createVideoMetaService(
  options: VideoMetaServiceOptions = {},
): VideoMetaService {
  const fetchImpl = options.fetchImpl ?? electronFetch();
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const cache = new Map<string, VideoMeta>();

  const lookup: VideoMetaLookup = async (videoId) => {
    if (!isVideoId(videoId)) return null;

    const cached = cache.get(videoId);
    if (cached !== undefined) return cached;

    try {
      const response = await fetchImpl(oembedUrl(videoId), {
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) return null;

      const meta = parseOembedPayload(await response.json());
      if (meta === null) return null;

      cache.set(videoId, meta);
      if (cache.size > MAX_CACHE_ENTRIES) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined) cache.delete(oldest);
      }
      return meta;
    } catch {
      return null;
    }
  };

  return {
    lookup,
    clear: () => cache.clear(),
  };
}

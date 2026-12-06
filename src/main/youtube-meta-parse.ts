import type { VideoMeta } from "@shared/ipc";

const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

/** True when `value` is a syntactically valid 11-character YouTube id. */
export function isVideoId(value: string): boolean {
  return VIDEO_ID_PATTERN.test(value);
}

/** Builds the oEmbed endpoint URL for a YouTube video id. */
export function oembedUrl(videoId: string): string {
  const watchUrl = `https://www.youtube.com/watch?v=${videoId}`;
  return (
    "https://www.youtube.com/oembed?url=" +
    encodeURIComponent(watchUrl) +
    "&format=json"
  );
}

interface OEmbedPayload {
  title?: unknown;
  author_name?: unknown;
}

/** Extracts `{ title, channel }` from an oEmbed payload, or null. */
export function parseOembedPayload(payload: unknown): VideoMeta | null {
  if (typeof payload !== "object" || payload === null) return null;
  const value = payload as OEmbedPayload;
  if (typeof value.title !== "string" || value.title.trim() === "") {
    return null;
  }
  return {
    title: value.title.trim(),
    channel:
      typeof value.author_name === "string" ? value.author_name.trim() : "",
  };
}

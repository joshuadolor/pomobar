import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { YouTubeLink } from "@domain/youtube";
import {
  cachedVideoMeta,
  clearVideoMetaCache,
  fetchVideoTitle,
} from "../../src/renderer/src/lib/youtube-meta";

const link: YouTubeLink = {
  videoId: "jfKfPfyJRdk",
  playlistId: null,
  startSeconds: 0,
  url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
};

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

describe("fetchVideoTitle", () => {
  beforeEach(() => {
    clearVideoMetaCache();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns the title and channel from oEmbed", async () => {
    const fetchMock = vi.fn(async (_input: string) =>
      jsonResponse({ title: "lofi radio", author_name: "Lofi Girl" }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchVideoTitle(link)).resolves.toEqual({
      title: "lofi radio",
      channel: "Lofi Girl",
    });
    const called = fetchMock.mock.calls[0]?.[0];
    expect(String(called)).toContain("format=json");
    expect(String(called)).toContain("youtube.com%2Fwatch%3Fv%3DjfKfPfyJRdk");
  });

  it("caches successful results for the session", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ title: "lofi radio", author_name: "Lofi Girl" }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await fetchVideoTitle(link);
    await fetchVideoTitle(link);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(cachedVideoMeta(link.videoId)?.title).toBe("lofi radio");
  });

  it("returns null on HTTP errors and never throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({}, 404)));
    await expect(fetchVideoTitle(link)).resolves.toBeNull();
    expect(cachedVideoMeta(link.videoId)).toBeNull();
  });

  it("returns null on network failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );
    await expect(fetchVideoTitle(link)).resolves.toBeNull();
  });

  it("returns null when the payload has no title", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ author_name: "x" })));
    await expect(fetchVideoTitle(link)).resolves.toBeNull();
  });

  it("returns null immediately when the signal is already aborted", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    controller.abort();
    await expect(fetchVideoTitle(link, controller.signal)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

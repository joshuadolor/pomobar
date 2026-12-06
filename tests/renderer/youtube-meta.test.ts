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

const metaMock = vi.fn();

describe("fetchVideoTitle", () => {
  beforeEach(() => {
    clearVideoMetaCache();
    metaMock.mockReset();
    metaMock.mockResolvedValue({ title: "lofi radio", channel: "Lofi Girl" });
    vi.stubGlobal("window", {
      pomobar: { youtube: { meta: metaMock } },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("delegates to the main-process bridge and returns its DTO", async () => {
    await expect(fetchVideoTitle(link)).resolves.toEqual({
      title: "lofi radio",
      channel: "Lofi Girl",
    });
    expect(metaMock).toHaveBeenCalledWith(link.videoId);
  });

  it("caches successful results for the session", async () => {
    await fetchVideoTitle(link);
    await fetchVideoTitle(link);

    expect(metaMock).toHaveBeenCalledTimes(1);
    expect(cachedVideoMeta(link.videoId)?.title).toBe("lofi radio");
  });

  it("returns null when the bridge has no metadata", async () => {
    metaMock.mockResolvedValue(null);
    await expect(fetchVideoTitle(link)).resolves.toBeNull();
    expect(cachedVideoMeta(link.videoId)).toBeNull();
  });

  it("returns null and does not call the bridge when already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(fetchVideoTitle(link, controller.signal)).resolves.toBeNull();
    expect(metaMock).not.toHaveBeenCalled();
  });

  it("returns null and never throws when the bridge rejects", async () => {
    metaMock.mockRejectedValue(new Error("ipc down"));
    await expect(fetchVideoTitle(link)).resolves.toBeNull();
  });
});

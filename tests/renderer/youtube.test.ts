import { describe, expect, it } from "vitest";
import type { YouTubeLink } from "@domain/youtube";
import {
  PLAYER_READY_TIMEOUT_MS,
  buildEmbedSrc,
  shouldFallBack,
  youtubeOrigin,
} from "../../src/renderer/src/lib/view";

const link: YouTubeLink = {
  videoId: "jfKfPfyJRdk",
  playlistId: null,
  startSeconds: 0,
  url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
};

describe("youtubeOrigin", () => {
  it("omits the origin for file:// loads", () => {
    expect(youtubeOrigin({ protocol: "file:", origin: "null" })).toBeNull();
  });

  it("omits the origin when the origin string is 'null'", () => {
    expect(youtubeOrigin({ protocol: "https:", origin: "null" })).toBeNull();
  });

  it("returns the origin for http and https pages", () => {
    expect(youtubeOrigin({ protocol: "http:", origin: "http://127.0.0.1:5199" })).toBe(
      "http://127.0.0.1:5199",
    );
    expect(youtubeOrigin({ protocol: "https:", origin: "https://example.com" })).toBe(
      "https://example.com",
    );
  });
});

describe("buildEmbedSrc", () => {
  it("builds a direct embed with autoplay", () => {
    expect(buildEmbedSrc(link, { autoplay: true, direct: true })).toBe(
      "https://www.youtube.com/embed/jfKfPfyJRdk?autoplay=1&controls=0&disablekb=1&loop=1&modestbranding=1&playlist=jfKfPfyJRdk&playsinline=1&rel=0",
    );
  });

  it("builds a direct embed with autoplay disabled", () => {
    expect(buildEmbedSrc(link, { autoplay: false, direct: true })).toBe(
      "https://www.youtube.com/embed/jfKfPfyJRdk?autoplay=0&controls=0&disablekb=1&loop=1&modestbranding=1&playlist=jfKfPfyJRdk&playsinline=1&rel=0",
    );
  });

  it("includes enablejsapi and an encoded origin in API mode", () => {
    expect(
      buildEmbedSrc(link, {
        autoplay: true,
        direct: false,
        origin: "http://127.0.0.1:5199",
      }),
    ).toBe(
      "https://www.youtube.com/embed/jfKfPfyJRdk?controls=0&disablekb=1&enablejsapi=1&loop=1&modestbranding=1&origin=http%3A%2F%2F127.0.0.1%3A5199&playlist=jfKfPfyJRdk&playsinline=1&rel=0",
    );
  });

  it("leaves origin out in API mode when none is supplied", () => {
    const src = buildEmbedSrc(link, { autoplay: true, direct: false, origin: null });
    expect(src).toBe(
      "https://www.youtube.com/embed/jfKfPfyJRdk?controls=0&disablekb=1&enablejsapi=1&loop=1&modestbranding=1&playlist=jfKfPfyJRdk&playsinline=1&rel=0",
    );
    expect(src).not.toContain("origin=");
  });

  it("adds start only when there is a start offset", () => {
    expect(buildEmbedSrc(link, { autoplay: true, direct: true })).not.toContain(
      "start=",
    );
    expect(
      buildEmbedSrc(link, { autoplay: true, direct: true, startSeconds: 90 }),
    ).toContain("start=90");
  });

  it("falls back to the link's own start offset", () => {
    const withStart: YouTubeLink = { ...link, startSeconds: 42 };
    expect(buildEmbedSrc(withStart, { autoplay: true, direct: true })).toContain(
      "start=42",
    );
  });

  it("always includes the playlist loop param", () => {
    const src = buildEmbedSrc(link, { autoplay: true, direct: true });
    expect(src).toContain("loop=1");
    expect(src).toContain("playlist=jfKfPfyJRdk");
  });
});

describe("shouldFallBack", () => {
  it("stays on the API before the readiness window elapses", () => {
    expect(shouldFallBack("api", 0, false)).toBe(false);
    expect(shouldFallBack("api", PLAYER_READY_TIMEOUT_MS - 1, false)).toBe(false);
  });

  it("falls back when the API never became ready", () => {
    expect(shouldFallBack("api", PLAYER_READY_TIMEOUT_MS, false)).toBe(true);
    expect(shouldFallBack("api", 10_000, false)).toBe(true);
  });

  it("never falls back once the player is ready", () => {
    expect(shouldFallBack("api", 10_000, true)).toBe(false);
  });

  it("only applies to the API mode", () => {
    expect(shouldFallBack("direct", 10_000, false)).toBe(false);
    expect(shouldFallBack("idle", 10_000, false)).toBe(false);
  });
});

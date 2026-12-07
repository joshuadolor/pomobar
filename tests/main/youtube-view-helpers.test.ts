import { describe, expect, it } from "vitest";
import type { YouTubeLink } from "@domain/youtube";
import {
  DEFAULT_VIEW_BOUNDS,
  clampBounds,
  isAllowedYouTubeUrl,
  statusForEvent,
  watchUrl,
} from "../../src/main/youtube-view-helpers";

const link: YouTubeLink = {
  videoId: "jfKfPfyJRdk",
  playlistId: null,
  startSeconds: 0,
  url: "https://www.youtube.com/watch?v=jfKfPfyJRdk",
};

describe("watchUrl", () => {
  it("builds the plain watch URL for a video without a start offset", () => {
    expect(watchUrl(link)).toBe(
      "https://www.youtube.com/watch?v=jfKfPfyJRdk",
    );
  });

  it("adds the t param in seconds when startSeconds is positive", () => {
    expect(watchUrl({ ...link, startSeconds: 90 })).toBe(
      "https://www.youtube.com/watch?v=jfKfPfyJRdk&t=90s",
    );
  });

  it("omits t for a zero start offset", () => {
    expect(watchUrl({ ...link, startSeconds: 0 })).not.toContain("&t=");
  });

  it("rounds fractional start offsets", () => {
    expect(watchUrl({ ...link, startSeconds: 89.6 })).toContain("&t=90s");
  });

  it("encodes the video id", () => {
    expect(watchUrl({ ...link, videoId: "a b/c" })).toBe(
      "https://www.youtube.com/watch?v=a%20b%2Fc",
    );
  });
});

describe("clampBounds", () => {
  it("keeps bounds that already fit the content area", () => {
    expect(
      clampBounds({ x: 20, y: 40, width: 320, height: 180 }, { width: 384, height: 660 }),
    ).toEqual({ x: 20, y: 40, width: 320, height: 180 });
  });

  it("clamps negative x and y to zero", () => {
    expect(
      clampBounds({ x: -10, y: -5, width: 100, height: 50 }, { width: 384, height: 660 }),
    ).toEqual({ x: 0, y: 0, width: 100, height: 50 });
  });

  it("clamps width and height to the content size", () => {
    expect(
      clampBounds({ x: 0, y: 0, width: 900, height: 900 }, { width: 384, height: 660 }),
    ).toEqual({ x: 0, y: 0, width: 384, height: 660 });
  });

  it("never shrinks the view below one pixel", () => {
    expect(
      clampBounds({ x: 0, y: 0, width: 0, height: -20 }, { width: 384, height: 660 }),
    ).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it("falls back safely for NaN and Infinity", () => {
    expect(
      clampBounds(
        { x: Number.NaN, y: Number.POSITIVE_INFINITY, width: Number.NaN, height: Number.NEGATIVE_INFINITY },
        { width: 384, height: 660 },
      ),
    ).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });

  it("rounds fractional values to integers", () => {
    expect(
      clampBounds({ x: 10.4, y: 20.6, width: 100.5, height: 50.2 }, { width: 384, height: 660 }),
    ).toEqual({ x: 10, y: 21, width: 101, height: 50 });
  });

  it("keeps x and y inside the content area", () => {
    expect(
      clampBounds({ x: 500, y: 900, width: 10, height: 10 }, { width: 384, height: 660 }),
    ).toEqual({ x: 383, y: 659, width: 10, height: 10 });
  });

  it("handles a zero content size by clamping to 1x1", () => {
    expect(
      clampBounds({ x: 0, y: 0, width: 300, height: 200 }, { width: 0, height: 0 }),
    ).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });
});

describe("isAllowedYouTubeUrl", () => {
  it("allows youtube watch pages and its subdomains", () => {
    expect(isAllowedYouTubeUrl("https://www.youtube.com/watch?v=jfKfPfyJRdk")).toBe(true);
    expect(isAllowedYouTubeUrl("https://m.youtube.com/watch?v=jfKfPfyJRdk")).toBe(true);
    expect(isAllowedYouTubeUrl("https://youtube.com")).toBe(true);
  });

  it("allows sign-in and consent domains", () => {
    expect(isAllowedYouTubeUrl("https://accounts.google.com/v3/signin")).toBe(true);
    expect(isAllowedYouTubeUrl("https://consent.youtube.com/m?continue=1")).toBe(true);
    expect(isAllowedYouTubeUrl("https://www.youtube-nocookie.com/embed/x")).toBe(true);
  });

  it("rejects arbitrary hosts", () => {
    expect(isAllowedYouTubeUrl("https://evil.example/watch")).toBe(false);
    expect(isAllowedYouTubeUrl("https://youtube.com.evil.example/")).toBe(false);
    expect(isAllowedYouTubeUrl("https://accounts.google.com.evil.example/")).toBe(false);
  });

  it("rejects non-https and script schemes", () => {
    expect(isAllowedYouTubeUrl("https://youtube.com/watch?v=x")).toBe(true);
    expect(isAllowedYouTubeUrl("http://www.youtube.com/watch?v=x")).toBe(false);
    expect(isAllowedYouTubeUrl("javascript:alert(1)")).toBe(false);
    expect(isAllowedYouTubeUrl("file:///etc/passwd")).toBe(false);
    expect(isAllowedYouTubeUrl("app://pomobar/index.html")).toBe(false);
  });

  it("rejects malformed URLs without throwing", () => {
    expect(isAllowedYouTubeUrl("")).toBe(false);
    expect(isAllowedYouTubeUrl("not a url")).toBe(false);
  });
});

describe("statusForEvent", () => {
  it("maps the loading, playing and paused events", () => {
    expect(statusForEvent("did-start-loading")).toBe("loading");
    expect(statusForEvent("media-started-playing")).toBe("playing");
    expect(statusForEvent("media-paused")).toBe("paused");
  });

  it("maps a failed load to an error", () => {
    expect(statusForEvent("did-fail-load")).toBe("error");
  });

  it("ignores unrelated events", () => {
    expect(statusForEvent("did-finish-load")).toBeNull();
    expect(statusForEvent("")).toBeNull();
  });
});

describe("DEFAULT_VIEW_BOUNDS", () => {
  it("collapses the view to a 1x1 corner box", () => {
    expect(DEFAULT_VIEW_BOUNDS).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });
});

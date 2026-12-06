import { describe, expect, it } from "vitest";
import {
  YOUTUBE_URL_EXAMPLE,
  describeLink,
  parseYouTubeInput,
  toEmbedUrl,
} from "@domain/youtube";

const ID = "jfKfPfyJRdk";

describe("parseYouTubeInput — accepted flavours", () => {
  it("accepts a bare 11-character video id", () => {
    const link = parseYouTubeInput(ID);
    expect(link?.videoId).toBe(ID);
    expect(link?.playlistId).toBeNull();
    expect(link?.startSeconds).toBe(0);
  });

  it("accepts a standard watch URL", () => {
    expect(parseYouTubeInput(YOUTUBE_URL_EXAMPLE)?.videoId).toBe(ID);
  });

  it("accepts a watch URL without a scheme", () => {
    expect(parseYouTubeInput(`youtube.com/watch?v=${ID}`)?.videoId).toBe(ID);
  });

  it("accepts m.youtube.com and music.youtube.com", () => {
    expect(parseYouTubeInput(`https://m.youtube.com/watch?v=${ID}`)?.videoId).toBe(ID);
    expect(
      parseYouTubeInput(`https://music.youtube.com/watch?v=${ID}`)?.videoId,
    ).toBe(ID);
  });

  it("accepts youtube-nocookie.com", () => {
    expect(
      parseYouTubeInput(`https://www.youtube-nocookie.com/embed/${ID}`)?.videoId,
    ).toBe(ID);
    expect(
      parseYouTubeInput(`https://youtube-nocookie.com/embed/${ID}`)?.videoId,
    ).toBe(ID);
  });

  it("accepts youtu.be links, with and without a scheme", () => {
    expect(parseYouTubeInput(`https://youtu.be/${ID}`)?.videoId).toBe(ID);
    expect(parseYouTubeInput(`youtu.be/${ID}`)?.videoId).toBe(ID);
  });

  it("accepts shorts, embed and live paths", () => {
    expect(parseYouTubeInput(`https://www.youtube.com/shorts/${ID}`)?.videoId).toBe(ID);
    expect(parseYouTubeInput(`https://www.youtube.com/embed/${ID}`)?.videoId).toBe(ID);
    expect(parseYouTubeInput(`https://www.youtube.com/live/${ID}`)?.videoId).toBe(ID);
  });

  it("trims surrounding whitespace", () => {
    expect(parseYouTubeInput(`   ${ID}   `)?.videoId).toBe(ID);
    expect(
      parseYouTubeInput(`  https://youtu.be/${ID}  `)?.videoId,
    ).toBe(ID);
  });
});

describe("parseYouTubeInput — timestamps", () => {
  it("parses t in plain seconds", () => {
    expect(parseYouTubeInput(`https://youtu.be/${ID}?t=90`)?.startSeconds).toBe(90);
  });

  it("parses the t=90s form", () => {
    expect(
      parseYouTubeInput(`https://www.youtube.com/watch?v=${ID}&t=90s`)?.startSeconds,
    ).toBe(90);
  });

  it("parses the t=1m30s form", () => {
    expect(
      parseYouTubeInput(`https://www.youtube.com/watch?v=${ID}&t=1m30s`)?.startSeconds,
    ).toBe(90);
  });

  it("parses the t=1h2m3s form", () => {
    expect(
      parseYouTubeInput(`https://www.youtube.com/watch?v=${ID}&t=1h2m3s`)?.startSeconds,
    ).toBe(3_723);
  });

  it("also accepts start as an alias", () => {
    expect(
      parseYouTubeInput(`https://www.youtube.com/watch?v=${ID}&start=42`)?.startSeconds,
    ).toBe(42);
  });

  it("falls back to zero for an invalid timestamp", () => {
    expect(
      parseYouTubeInput(`https://www.youtube.com/watch?v=${ID}&t=nonsense`)?.startSeconds,
    ).toBe(0);
    expect(
      parseYouTubeInput(`https://www.youtube.com/watch?v=${ID}&t=`)?.startSeconds,
    ).toBe(0);
  });
});

describe("parseYouTubeInput — playlists", () => {
  it("captures a playlist id", () => {
    const link = parseYouTubeInput(
      `https://www.youtube.com/watch?v=${ID}&list=PL123abc`,
    );
    expect(link?.playlistId).toBe("PL123abc");
  });

  it("treats an empty list as no playlist", () => {
    expect(
      parseYouTubeInput(`https://www.youtube.com/watch?v=${ID}&list=`)?.playlistId,
    ).toBeNull();
  });
});

describe("parseYouTubeInput — rejections", () => {
  it("rejects non-YouTube hosts", () => {
    expect(parseYouTubeInput("https://vimeo.com/123")).toBeNull();
  });

  it("rejects javascript: and data: URLs", () => {
    expect(parseYouTubeInput("javascript:alert(1)")).toBeNull();
    expect(parseYouTubeInput("data:text/html,hello")).toBeNull();
  });

  it("rejects invalid or short video ids", () => {
    expect(parseYouTubeInput("https://youtu.be/abc")).toBeNull();
    expect(parseYouTubeInput("https://www.youtube.com/watch?v=tooshort")).toBeNull();
  });

  it("rejects unsupported paths and missing ids", () => {
    expect(parseYouTubeInput("https://www.youtube.com/watch")).toBeNull();
    expect(parseYouTubeInput("https://www.youtube.com/channel/abc")).toBeNull();
  });

  it("rejects empty and junk input without throwing", () => {
    expect(parseYouTubeInput("")).toBeNull();
    expect(parseYouTubeInput("   ")).toBeNull();
    expect(parseYouTubeInput("not a url at all")).toBeNull();
  });
});

describe("toEmbedUrl", () => {
  it("builds the base embed URL", () => {
    const link = parseYouTubeInput(ID);
    expect(link).not.toBeNull();
    expect(toEmbedUrl(link!)).toBe(
      `https://www.youtube.com/embed/${ID}?enablejsapi=1&rel=0&modestbranding=1&playsinline=1`,
    );
  });

  it("appends playlist and start when present", () => {
    const link = parseYouTubeInput(
      `https://www.youtube.com/watch?v=${ID}&list=PL123&t=90`,
    );
    const url = toEmbedUrl(link!);
    expect(url).toContain("&list=PL123");
    expect(url).toContain("&start=90");
  });
});

describe("describeLink", () => {
  it("describes a plain video", () => {
    expect(describeLink(parseYouTubeInput(ID)!)).toBe(`youtube.com · video ${ID}`);
  });

  it("describes a video with a playlist", () => {
    const link = parseYouTubeInput(`https://youtu.be/${ID}?list=PL123`)!;
    expect(describeLink(link)).toBe(`video ${ID} · playlist PL123`);
  });
});

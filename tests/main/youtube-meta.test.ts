import { describe, expect, it, vi } from "vitest";
import {
  isVideoId,
  oembedUrl,
  parseOembedPayload,
} from "../../src/main/youtube-meta-parse";
import { createVideoMetaService } from "../../src/main/youtube-meta";

const VIDEO_ID = "jfKfPfyJRdk";

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

const okFetch = (body: unknown = { title: "x", author_name: "y" }) =>
  vi.fn(async (_input: string, _init?: RequestInit) => jsonResponse(body));

describe("isVideoId", () => {
  it("accepts 11-character ids with url-safe characters", () => {
    expect(isVideoId("jfKfPfyJRdk")).toBe(true);
    expect(isVideoId("_-abcdefgHI")).toBe(true);
  });

  it("rejects short, long and invalid-character ids", () => {
    expect(isVideoId("short")).toBe(false);
    expect(isVideoId("jfKfPfyJRdkEXTRA")).toBe(false);
    expect(isVideoId("jfKfPfyJR!k")).toBe(false);
    expect(isVideoId("")).toBe(false);
  });
});

describe("oembedUrl", () => {
  it("encodes the watch url and asks for json", () => {
    expect(oembedUrl(VIDEO_ID)).toBe(
      "https://www.youtube.com/oembed?url=" +
        "https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3DjfKfPfyJRdk" +
        "&format=json",
    );
  });
});

describe("parseOembedPayload", () => {
  it("returns trimmed title and channel", () => {
    expect(parseOembedPayload({ title: "  lofi  ", author_name: " Lofi " })).toEqual(
      { title: "lofi", channel: "Lofi" },
    );
  });

  it("returns null when the title is missing or blank", () => {
    expect(parseOembedPayload({ author_name: "x" })).toBeNull();
    expect(parseOembedPayload({ title: "   ", author_name: "x" })).toBeNull();
  });

  it("uses an empty channel when the author is absent", () => {
    expect(parseOembedPayload({ title: "lofi" })).toEqual({
      title: "lofi",
      channel: "",
    });
  });

  it("returns null for non-object and null payloads", () => {
    expect(parseOembedPayload("nope")).toBeNull();
    expect(parseOembedPayload(null)).toBeNull();
    expect(parseOembedPayload(42)).toBeNull();
  });
});

describe("createVideoMetaService", () => {
  it("caches a successful lookup so fetch runs once for two calls", async () => {
    const fetchImpl = okFetch({ title: "lofi radio", author_name: "Lofi Girl" });
    const service = createVideoMetaService({ fetchImpl });

    const first = await service.lookup(VIDEO_ID);
    const second = await service.lookup(VIDEO_ID);

    expect(first).toEqual({ title: "lofi radio", channel: "Lofi Girl" });
    expect(second).toEqual(first);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("does not call fetch for an invalid id", async () => {
    const fetchImpl = okFetch();
    const service = createVideoMetaService({ fetchImpl });

    await expect(service.lookup("nope")).resolves.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns null on an HTTP error", async () => {
    const service = createVideoMetaService({
      fetchImpl: vi.fn(async () => jsonResponse({}, 404)),
    });
    await expect(service.lookup(VIDEO_ID)).resolves.toBeNull();
  });

  it("returns null when fetch throws", async () => {
    const service = createVideoMetaService({
      fetchImpl: vi.fn(async () => {
        throw new Error("offline");
      }),
    });
    await expect(service.lookup(VIDEO_ID)).resolves.toBeNull();
  });

  it("returns null when the request times out", async () => {
    const fetchImpl = vi.fn(
      (_input: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("The operation was aborted.", "AbortError"));
          });
        }),
    );
    const service = createVideoMetaService({ fetchImpl, timeoutMs: 5 });

    await expect(service.lookup(VIDEO_ID)).resolves.toBeNull();
  });

  it("returns null for an invalid payload shape", async () => {
    const service = createVideoMetaService({ fetchImpl: okFetch({ nope: true }) });
    await expect(service.lookup(VIDEO_ID)).resolves.toBeNull();
  });

  it("evicts the oldest entry past the 100-entry cap", async () => {
    const fetchImpl = okFetch({ title: "x", author_name: "y" });
    const service = createVideoMetaService({ fetchImpl });
    const ids = Array.from({ length: 101 }, (_, index) =>
      String(index + 1).padStart(11, "0"),
    );

    for (const id of ids) {
      await service.lookup(id);
    }
    expect(fetchImpl).toHaveBeenCalledTimes(101);

    // The first id was evicted, so looking it up again refetches.
    await service.lookup(ids[0]!);
    expect(fetchImpl).toHaveBeenCalledTimes(102);

    // The newest id is still cached.
    await service.lookup(ids[100]!);
    expect(fetchImpl).toHaveBeenCalledTimes(102);
  });

  it("clear() drops cached results", async () => {
    const fetchImpl = okFetch();
    const service = createVideoMetaService({ fetchImpl });

    await service.lookup(VIDEO_ID);
    service.clear();
    await service.lookup(VIDEO_ID);

    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

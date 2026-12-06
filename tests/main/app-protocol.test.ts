import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  APP_ORIGIN,
  appUrl,
  mimeFor,
  resolveAssetPath,
} from "../../src/main/app-protocol-paths";

const ROOT = path.resolve("/tmp/pomobar-renderer");

describe("resolveAssetPath", () => {
  it("maps an empty request path to index.html", () => {
    expect(resolveAssetPath("", ROOT)).toBe(path.join(ROOT, "index.html"));
  });

  it("maps / to index.html", () => {
    expect(resolveAssetPath("/", ROOT)).toBe(path.join(ROOT, "index.html"));
  });

  it("resolves /index.html", () => {
    expect(resolveAssetPath("/index.html", ROOT)).toBe(
      path.join(ROOT, "index.html"),
    );
  });

  it("resolves an asset bundle path", () => {
    expect(resolveAssetPath("/assets/app.js", ROOT)).toBe(
      path.join(ROOT, "assets/app.js"),
    );
  });

  it("resolves nested directories", () => {
    expect(resolveAssetPath("/assets/chunks/vendor.js", ROOT)).toBe(
      path.join(ROOT, "assets/chunks/vendor.js"),
    );
  });

  it("normalises a safe .. segment back inside the root", () => {
    expect(resolveAssetPath("/assets/../index.html", ROOT)).toBe(
      path.join(ROOT, "index.html"),
    );
  });

  it("rejects parent traversal", () => {
    expect(resolveAssetPath("/../secrets.txt", ROOT)).toBeNull();
  });

  it("rejects percent-encoded parent traversal", () => {
    expect(resolveAssetPath("/%2e%2e/secrets.txt", ROOT)).toBeNull();
  });

  it("rejects encoded slash traversal", () => {
    expect(resolveAssetPath("/..%2fsecrets", ROOT)).toBeNull();
  });

  it("rejects a path that escapes after descending into a directory", () => {
    expect(resolveAssetPath("/a/../../b", ROOT)).toBeNull();
  });

  it("rejects malformed percent sequences", () => {
    expect(resolveAssetPath("/%zz", ROOT)).toBeNull();
  });

  it("rejects null bytes", () => {
    expect(resolveAssetPath("/index.html\0.png", ROOT)).toBeNull();
  });

  it("rejects absolute Windows-style paths", () => {
    expect(resolveAssetPath("C:\\Windows\\win.ini", ROOT)).toBeNull();
    expect(resolveAssetPath("/C:/Windows/win.ini", ROOT)).toBeNull();
  });

  it("rejects a double-slash prefix", () => {
    expect(resolveAssetPath("//etc/passwd", ROOT)).toBeNull();
  });

  it("maps a directory request to its index.html", () => {
    expect(resolveAssetPath("/dir/", ROOT)).toBe(
      path.join(ROOT, "dir/index.html"),
    );
  });
});

describe("mimeFor", () => {
  it("returns javascript for scripts and modules", () => {
    expect(mimeFor(".js")).toBe("text/javascript");
    expect(mimeFor(".mjs")).toBe("text/javascript");
  });

  it("returns css for stylesheets", () => {
    expect(mimeFor(".css")).toBe("text/css");
  });

  it("returns html for documents", () => {
    expect(mimeFor(".html")).toBe("text/html");
  });

  it("returns svg for vector images", () => {
    expect(mimeFor(".svg")).toBe("image/svg+xml");
  });

  it("returns woff2 for fonts", () => {
    expect(mimeFor(".woff2")).toBe("font/woff2");
  });

  it("falls back to octet-stream for unknown extensions", () => {
    expect(mimeFor(".wasm")).toBe("application/octet-stream");
    expect(mimeFor("")).toBe("application/octet-stream");
  });
});

describe("appUrl", () => {
  it("builds the index URL when no path is given", () => {
    expect(appUrl(ROOT, "")).toBe(`${APP_ORIGIN}/index.html`);
    expect(appUrl(ROOT, "/")).toBe(`${APP_ORIGIN}/index.html`);
  });

  it("builds a URL for a specific path", () => {
    expect(appUrl(ROOT, "/index.html")).toBe(`${APP_ORIGIN}/index.html`);
    expect(appUrl(ROOT, "assets/app.js")).toBe(`${APP_ORIGIN}/assets/app.js`);
  });
});

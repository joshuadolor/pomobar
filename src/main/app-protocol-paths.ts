import path from "node:path";

export const APP_SCHEME = "app";
export const APP_HOST = "pomobar";
export const APP_ORIGIN = `app://${APP_HOST}`;

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
  ".map": "application/json",
};

/** Returns the MIME type for a file extension (with or without the leading dot). */
export function mimeFor(extension: string): string {
  const normalised = extension.toLowerCase();
  const key = normalised.startsWith(".") ? normalised : `.${normalised}`;
  return MIME_TYPES[key] ?? "application/octet-stream";
}

/** Builds an `app://pomobar/...` URL for a renderer path. */
export function appUrl(rendererRoot: string, pathname: string): string {
  void rendererRoot;
  const trimmed = pathname.trim();
  if (trimmed === "" || trimmed === "/") return `${APP_ORIGIN}/index.html`;
  return `${APP_ORIGIN}${trimmed.startsWith("/") ? trimmed : `/${trimmed}`}`;
}

/**
 * Resolves a request pathname to an absolute file inside the renderer root.
 *
 * Returns `null` for malformed encodings, null bytes, Windows-style absolute
 * paths and anything that would escape the renderer root.
 */
export function resolveAssetPath(
  requestPath: string,
  rendererRoot: string,
): string | null {
  if (requestPath.includes("\0")) return null;

  let decoded: string;
  try {
    decoded = decodeURIComponent(requestPath);
  } catch {
    return null;
  }

  if (decoded.includes("\0")) return null;

  // Absolute Windows-ish paths are never valid renderer assets.
  if (/^[a-zA-Z]:[\\/]/.test(decoded) || decoded.startsWith("\\\\")) return null;
  if (/^\/[a-zA-Z]:[\\/]/.test(decoded)) return null;

  let pathname = decoded;
  if (!pathname.startsWith("/")) pathname = `/${pathname}`;
  if (pathname === "/") return path.join(rendererRoot, "index.html");

  // A POSIX path starting with `//` is implementation-defined; reject it.
  if (pathname.startsWith("//")) return null;

  const isDirectory = pathname.endsWith("/");
  const root = path.resolve(rendererRoot);
  const resolved = path.resolve(root, `.${pathname}`);

  if (resolved !== root && !resolved.startsWith(`${root}${path.sep}`)) {
    return null;
  }

  return isDirectory ? path.join(resolved, "index.html") : resolved;
}

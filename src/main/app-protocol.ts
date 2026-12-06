import fs from "node:fs";
import path from "node:path";
import { protocol } from "electron";
import {
  APP_HOST,
  APP_SCHEME,
  mimeFor,
  resolveAssetPath,
} from "./app-protocol-paths";

export {
  APP_HOST,
  APP_ORIGIN,
  APP_SCHEME,
  appUrl,
  mimeFor,
  resolveAssetPath,
} from "./app-protocol-paths";

/**
 * Must run at module import time, before `app.whenReady()`.
 */
export function registerAppProtocolScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: APP_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        corsEnabled: true,
        stream: true,
      },
    },
  ]);
}

/**
 * Serves the built renderer from `app://pomobar/...`.
 */
export function registerAppProtocolHandler(rendererRoot: string): void {
  protocol.handle(APP_SCHEME, async (request) => {
    try {
      const method = request.method.toUpperCase();
      if (method !== "GET" && method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }

      const url = new URL(request.url);
      if (url.hostname !== APP_HOST) {
        return new Response("Not found", { status: 404 });
      }

      const file = resolveAssetPath(url.pathname, rendererRoot);
      if (file === null) {
        return new Response("Not found", { status: 404 });
      }

      const body = await fs.promises.readFile(file);
      return new Response(method === "HEAD" ? null : body, {
        status: 200,
        headers: { "content-type": mimeFor(path.extname(file)) },
      });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  });
}

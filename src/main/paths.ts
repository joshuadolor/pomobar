import path from "node:path";
import { app } from "electron";

/**
 * Resolves a file inside `resources/` for both development (cwd) and a
 * packaged app (`process.resourcesPath/resources`, where electron-builder
 * copies the `extraResources` entry).
 */
export function resourcesPath(file: string): string {
  const base = app.isPackaged
    ? path.join(process.resourcesPath, "resources")
    : path.join(process.cwd(), "resources");
  return path.join(base, file);
}

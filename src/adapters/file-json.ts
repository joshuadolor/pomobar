import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

/** Reads and parses a JSON file, returning null on ENOENT or malformed JSON. */
export async function readJsonFile<T>(file: string): Promise<T | null> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    return null;
  }

  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Writes JSON atomically via a temp file plus rename. */
export async function writeJsonAtomic(
  file: string,
  value: unknown,
): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;

  try {
    await writeFile(tmp, `${JSON.stringify(value, null, 2)}\n`, "utf8");
    await rename(tmp, file);
  } catch (error) {
    try {
      await unlink(tmp);
    } catch {
      // Temp file may never have been created; ignore cleanup failures.
    }
    throw error;
  }
}

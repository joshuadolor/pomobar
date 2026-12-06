export const DND_MAX_SHORTCUT_LENGTH = 128;

/**
 * Builds the argv used with `/usr/bin/shortcuts run <name>`. Returns null for
 * a blank name so callers can skip spawning entirely.
 */
export function dndArgv(shortcutName: string): string[] | null {
  const name = shortcutName.trim();
  if (name === "") return null;
  return ["run", name.slice(0, DND_MAX_SHORTCUT_LENGTH)];
}

export const TOGGLE_SHORTCUT = "CommandOrControl+Shift+M";

export interface ShortcutRegistration {
  accelerator: string;
  registered: boolean;
}

/** Pure description of a global-shortcut registration attempt. */
export function shortcutRegistration(
  accelerator: string,
  registered: boolean,
): ShortcutRegistration {
  return { accelerator, registered };
}

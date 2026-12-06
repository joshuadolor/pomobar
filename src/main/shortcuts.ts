export const TOGGLE_SHORTCUT = "Alt+CommandOrControl+P";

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

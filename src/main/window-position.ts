export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PopoverBoundsOptions {
  workArea: Rect;
  tray: Rect | null;
  size: { width: number; height: number };
  gap?: number;
}

export interface Point {
  x: number;
  y: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Places a fixed-size popover underneath a tray icon, clamped into the work
 * area. Without tray bounds the popover is centred in the work area instead.
 */
export function popoverBounds(opts: PopoverBoundsOptions): Point {
  const gap = opts.gap ?? 6;
  const { workArea, tray, size } = opts;

  if (tray === null) {
    return {
      x: Math.round(workArea.x + (workArea.width - size.width) / 2),
      y: Math.round(workArea.y + (workArea.height - size.height) / 2),
    };
  }

  const trayCenterX = tray.x + tray.width / 2;
  const maxX = workArea.x + workArea.width - size.width;
  const maxY = workArea.y + workArea.height - size.height;

  const x = clamp(Math.round(trayCenterX - size.width / 2), workArea.x, maxX);

  const below = Math.round(tray.y + tray.height + gap);
  const above = Math.round(tray.y - gap - size.height);
  const y = below + size.height > workArea.y + workArea.height ? above : below;

  return {
    x,
    y: clamp(y, workArea.y, maxY),
  };
}

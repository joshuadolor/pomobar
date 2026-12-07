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

export interface ExpandedBoundsOptions {
  current: Rect;
  workArea: Rect;
  desiredHeight: number;
  margin?: number;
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

/**
 * Grows or shrinks a popover vertically while keeping its horizontal position.
 * The top edge is preserved when possible; near the bottom of the work area the
 * window moves up just enough to fit. Height is always clamped inside the work
 * area with at least `margin` breathing room, and never drops below one pixel.
 */
export function expandedBounds(opts: ExpandedBoundsOptions): Rect {
  const margin = opts.margin ?? 12;
  const { current, workArea, desiredHeight } = opts;

  const top = Math.round(workArea.y + margin);
  const bottomLimit = Math.round(workArea.y + workArea.height - margin);
  const available = workArea.height - 2 * margin;
  const height = Math.max(1, Math.round(Math.min(desiredHeight, available)));

  let y = Math.round(current.y);

  // A window already taller than the display cannot be positioned relative to
  // its old top edge, so pin it to the top margin instead.
  if (current.height > workArea.height) {
    y = top;
  } else if (y + height > bottomLimit) {
    y = bottomLimit - height;
  }

  y = Math.max(y, top);

  return {
    x: Math.round(current.x),
    y,
    width: Math.round(current.width),
    height,
  };
}

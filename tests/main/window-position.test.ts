import { describe, expect, it } from "vitest";
import {
  expandedBounds,
  popoverBounds,
  type Rect,
} from "../../src/main/window-position";

const SIZE = { width: 384, height: 660 };
const WORK_AREA: Rect = { x: 0, y: 25, width: 1440, height: 875 };

describe("popoverBounds", () => {
  it("centres under a tray icon at the top of the screen", () => {
    const tray: Rect = { x: 700, y: 0, width: 24, height: 24 };

    expect(popoverBounds({ workArea: WORK_AREA, tray, size: SIZE })).toEqual({
      x: 520,
      y: 30,
    });
  });

  it("clamps to the right edge of the work area", () => {
    const tray: Rect = { x: 1400, y: 0, width: 24, height: 24 };

    expect(popoverBounds({ workArea: WORK_AREA, tray, size: SIZE })).toEqual({
      x: 1056,
      y: 30,
    });
  });

  it("clamps to the left edge of the work area", () => {
    const tray: Rect = { x: 0, y: 0, width: 24, height: 24 };

    expect(popoverBounds({ workArea: WORK_AREA, tray, size: SIZE })).toEqual({
      x: 0,
      y: 30,
    });
  });

  it("centres in the work area when there are no tray bounds", () => {
    expect(popoverBounds({ workArea: WORK_AREA, tray: null, size: SIZE })).toEqual({
      x: 528,
      y: 133,
    });
  });

  it("places the popover above a tray near the bottom when there is no room below", () => {
    const workArea: Rect = { x: 0, y: 0, width: 1000, height: 600 };
    const tray: Rect = { x: 400, y: 560, width: 24, height: 24 };

    expect(
      popoverBounds({
        workArea,
        tray,
        size: { width: 300, height: 400 },
        gap: 6,
      }),
    ).toEqual({ x: 262, y: 154 });
  });

  it("keeps negative multi-monitor coordinates", () => {
    const workArea: Rect = { x: -1920, y: 25, width: 1920, height: 1055 };
    const tray: Rect = { x: -500, y: 0, width: 24, height: 24 };

    expect(popoverBounds({ workArea, tray, size: SIZE })).toEqual({
      x: -680,
      y: 30,
    });
  });
});

describe("expandedBounds", () => {
  it("grows downwards when there is room below", () => {
    const current: Rect = { x: 500, y: 40, width: 384, height: 660 };
    const workArea: Rect = { x: 0, y: 0, width: 1440, height: 1200 };

    expect(
      expandedBounds({ current, workArea, desiredHeight: 860 }),
    ).toEqual({ x: 500, y: 40, width: 384, height: 860 });
  });

  it("shifts up when the new bottom would pass the work area", () => {
    const current: Rect = { x: 500, y: 200, width: 384, height: 660 };
    const workArea: Rect = { x: 0, y: 0, width: 1440, height: 900 };

    expect(
      expandedBounds({ current, workArea, desiredHeight: 860 }),
    ).toEqual({ x: 500, y: 28, width: 384, height: 860 });
  });

  it("clamps the height in a very short work area", () => {
    const current: Rect = { x: 100, y: 100, width: 384, height: 660 };
    const workArea: Rect = { x: 0, y: 0, width: 1000, height: 600 };

    expect(
      expandedBounds({ current, workArea, desiredHeight: 860 }),
    ).toEqual({ x: 100, y: 12, width: 384, height: 576 });
  });

  it("keeps negative coordinates on a secondary display", () => {
    const current: Rect = { x: -1500, y: 200, width: 384, height: 660 };
    const workArea: Rect = { x: -1920, y: -100, width: 1920, height: 1000 };

    expect(
      expandedBounds({ current, workArea, desiredHeight: 860 }),
    ).toEqual({ x: -1500, y: 28, width: 384, height: 860 });
  });

  it("pins a window that is already taller than the display to the top", () => {
    const current: Rect = { x: 500, y: 100, width: 384, height: 950 };
    const workArea: Rect = { x: 0, y: 0, width: 1440, height: 900 };

    expect(
      expandedBounds({ current, workArea, desiredHeight: 860 }),
    ).toEqual({ x: 500, y: 12, width: 384, height: 860 });
  });

  it("respects a custom margin on both edges", () => {
    const current: Rect = { x: 500, y: 0, width: 384, height: 660 };
    const workArea: Rect = { x: 0, y: 0, width: 1440, height: 900 };

    expect(
      expandedBounds({ current, workArea, desiredHeight: 1000, margin: 20 }),
    ).toEqual({ x: 500, y: 20, width: 384, height: 860 });
  });

  it("preserves x and width", () => {
    const current: Rect = { x: 17, y: 30, width: 401, height: 660 };
    const workArea: Rect = { x: 0, y: 0, width: 1440, height: 1200 };

    expect(
      expandedBounds({ current, workArea, desiredHeight: 700 }),
    ).toEqual({ x: 17, y: 30, width: 401, height: 700 });
  });

  it("never returns a height below one pixel", () => {
    const current: Rect = { x: 0, y: 0, width: 384, height: 660 };
    const workArea: Rect = { x: 0, y: 0, width: 1000, height: 20 };

    expect(
      expandedBounds({ current, workArea, desiredHeight: 860 }),
    ).toEqual({ x: 0, y: 12, width: 384, height: 1 });
  });
});

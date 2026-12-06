import { describe, expect, it } from "vitest";
import {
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

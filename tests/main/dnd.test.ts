import { describe, expect, it } from "vitest";
import { DND_MAX_SHORTCUT_LENGTH, dndArgv } from "../../src/main/dnd";

describe("dndArgv", () => {
  it("returns null for a blank shortcut name", () => {
    expect(dndArgv("")).toBeNull();
  });

  it("returns null for whitespace-only names", () => {
    expect(dndArgv("   \n\t ")).toBeNull();
  });

  it("trims the shortcut name", () => {
    expect(dndArgv("  Focus Mode  ")).toEqual(["run", "Focus Mode"]);
  });

  it("builds the shortcuts argv", () => {
    expect(dndArgv("Toggle DND")).toEqual(["run", "Toggle DND"]);
  });

  it("caps the name at the documented maximum length", () => {
    const long = "x".repeat(DND_MAX_SHORTCUT_LENGTH + 25);
    const argv = dndArgv(long);
    expect(argv).not.toBeNull();
    expect(argv?.[1]).toHaveLength(DND_MAX_SHORTCUT_LENGTH);
  });
});

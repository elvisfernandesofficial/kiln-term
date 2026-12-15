import { describe, expect, it } from "vitest";
import { COLORS, contrast, isColorId } from "./colors";
import { themes } from "./themes";

describe("colours", () => {
  it("every colour is clearly visible on every theme surface", () => {
    for (const t of themes)
      for (const [bg, min] of [[t.ui.bg, 3], [t.ui.bg2, 3], [t.ui.bg3, 2.4]] as const)
        for (const c of COLORS) expect(contrast(c.hex, bg), `${c.id} on ${t.id} ${bg}`).toBeGreaterThanOrEqual(min);
  });
  it("validates ids", () => {
    expect(isColorId("red")).toBe(true);
    expect(isColorId("mauve")).toBe(false);
    expect(isColorId(undefined)).toBe(false);
  });
});

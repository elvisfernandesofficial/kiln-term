import { describe, expect, it } from "vitest";
import { fuzzyFilter, fuzzyScore } from "./fuzzy";

describe("fuzzy", () => {
  it("matches subsequences only", () => {
    expect(fuzzyScore("nt", "New tab")).not.toBeNull();
    expect(fuzzyScore("xyz", "New tab")).toBeNull();
  });
  it("ranks tighter matches first", () => {
    const out = fuzzyFilter(["Close tab", "Toggle sidebar", "New tab"], "tab", (s) => s);
    expect(out[0]).toMatch(/tab$/);
    expect(out).not.toContain("Toggle sidebar");
  });
  it("returns everything for an empty query", () => {
    expect(fuzzyFilter(["a", "b"], "", (s) => s)).toEqual(["a", "b"]);
  });
});

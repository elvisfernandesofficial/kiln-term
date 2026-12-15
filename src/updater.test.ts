import { describe, expect, it } from "vitest";
import { compareVersions, isNewerVersion, percent, shouldAnnounce } from "./updater";

describe("compareVersions", () => {
  it("orders numerically, not as strings", () => {
    expect(compareVersions("0.1.2", "0.1.10")).toBe(-1);
    expect(compareVersions("0.2.0", "0.1.99")).toBe(1);
    expect(compareVersions("1.0.0", "v1.0.0")).toBe(0);
  });
  it("puts prereleases before the release", () => {
    expect(compareVersions("0.2.0-1", "0.2.0")).toBe(-1);
    expect(compareVersions("0.2.0", "0.2.0-1")).toBe(1);
    expect(compareVersions("0.2.0-1", "0.2.0-2")).toBe(-1);
    expect(compareVersions("0.2.0-2", "0.2.0-10")).toBe(-1);
    expect(compareVersions("0.2.0-alpha", "0.2.0-alpha.1")).toBe(-1);
    expect(compareVersions("0.2.0-1", "0.2.0-alpha")).toBe(-1);
  });
  it("rejects junk", () => {
    expect(compareVersions("abc", "0.1.0")).toBeNull();
    expect(isNewerVersion("0.1.0", "latest")).toBe(false);
  });
});

describe("shouldAnnounce", () => {
  it("only announces newer versions the user has not dismissed", () => {
    expect(shouldAnnounce("0.1.2", "0.1.3", null)).toBe(true);
    expect(shouldAnnounce("0.1.2", "0.1.2", null)).toBe(false);
    expect(shouldAnnounce("0.1.3", "0.1.2", null)).toBe(false);
    expect(shouldAnnounce("0.1.2", "0.1.3", "0.1.3")).toBe(false);
    expect(shouldAnnounce("0.1.2", "0.1.4", "0.1.3")).toBe(true);
  });
});

describe("percent", () => {
  it("is null without a total and clamps otherwise", () => {
    expect(percent(10, null)).toBeNull();
    expect(percent(10, 0)).toBeNull();
    expect(percent(50, 200)).toBe(25);
    expect(percent(300, 200)).toBe(100);
  });
});

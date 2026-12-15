import { describe, expect, it } from "vitest";
import { acceptCwd, cleanCwd, CwdTracker } from "./cwd";

describe("cleanCwd", () => {
  it("accepts absolute paths of every kind", () => {
    expect(cleanCwd("/home/me")).toBe("/home/me");
    expect(cleanCwd("C:/Users/me")).toBe("C:/Users/me");
    expect(cleanCwd("D:\\x")).toBe("D:\\x");
    expect(cleanCwd("\\\\server\\share")).toBe("\\\\server\\share");
  });
  it("rejects empty, relative, control characters and non-strings", () => {
    for (const bad of ["", "  ", "~", "src/x", "/a\u0007b", undefined, null, 5, "x".repeat(5000)]) {
      expect(cleanCwd(bad)).toBeNull();
    }
  });
});

describe("acceptCwd", () => {
  it("never replaces a Windows path with a bare root", () => {
    expect(acceptCwd("C:/Users/me", "/")).toBeNull();
    expect(acceptCwd("/home/me", "/")).toBe("/");
  });
  it("ignores unusable values", () => {
    expect(acceptCwd("/a", "")).toBeNull();
  });
});

describe("CwdTracker", () => {
  it("records reports normally", () => {
    const t = new CwdTracker();
    expect(t.report("/a", "/b")).toBe("/b");
  });
  it("keeps the saved directory after a fallback until the user types", () => {
    const t = new CwdTracker();
    t.fellBack();
    expect(t.report("/gone", "/home/me")).toBeNull();
    expect(t.report("/gone", "/home/me")).toBeNull();
    t.input();
    expect(t.report("/gone", "/home/me")).toBe("/home/me");
  });
  it("reset clears the hold for a restarted shell", () => {
    const t = new CwdTracker();
    t.fellBack();
    t.reset();
    expect(t.isHolding).toBe(false);
  });
});

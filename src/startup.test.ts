import { describe, expect, it } from "vitest";
import { cleanStartup, MAX_STARTUP_LINES, shouldRunStartup, startupInput, startupSummary } from "./startup";

describe("cleanStartup", () => {
  it("keeps normal commands and normalises line breaks", () => {
    expect(cleanStartup("cd ~/app\r\nnpm run dev\r\n")).toBe("cd ~/app\nnpm run dev");
  });
  it("strips escape sequences and other control characters", () => {
    expect(cleanStartup("echo hi\x1b[31m\x00\x07 there")).toBe("echo hi[31m there");
  });
  it("returns undefined for empty or non-string input", () => {
    expect(cleanStartup("  \n\n ")).toBeUndefined();
    expect(cleanStartup(42)).toBeUndefined();
    expect(cleanStartup(undefined)).toBeUndefined();
  });
  it("limits the number of lines", () => {
    const many = Array.from({ length: 50 }, (_, i) => `echo ${i}`).join("\n");
    expect(cleanStartup(many)!.split("\n")).toHaveLength(MAX_STARTUP_LINES);
  });
});

describe("startupInput", () => {
  it("types each line followed by Enter and skips blank lines", () => {
    expect(startupInput("a\n\nb")).toBe("a\rb\r");
    expect(startupInput("")).toBe("");
  });
});

describe("startupSummary", () => {
  it("shows the first line and how many more", () => {
    expect(startupSummary("a\nb\nc")).toBe("a (+2 more)");
    expect(startupSummary("a")).toBe("a");
  });
});

describe("shouldRunStartup", () => {
  const base = { command: "ls", trusted: true, restored: false, onRestore: false, restart: false };
  it("runs on fresh starts", () => expect(shouldRunStartup(base)).toBe(true));
  it("does not run without a command", () => expect(shouldRunStartup({ ...base, command: undefined })).toBe(false));
  it("never runs while blocked, even on restart or restore", () => {
    expect(shouldRunStartup({ ...base, trusted: false })).toBe(false);
    expect(shouldRunStartup({ ...base, trusted: false, restart: true })).toBe(false);
    expect(shouldRunStartup({ ...base, trusted: false, restored: true, onRestore: true })).toBe(false);
  });
  it("skips restored panes unless the user opted in", () => {
    expect(shouldRunStartup({ ...base, restored: true })).toBe(false);
    expect(shouldRunStartup({ ...base, restored: true, onRestore: true })).toBe(true);
  });
  it("runs again when a shell is restarted", () => {
    expect(shouldRunStartup({ ...base, restored: true, restart: true })).toBe(true);
  });
});

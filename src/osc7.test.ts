import { describe, expect, it } from "vitest";
import { parseOsc7 } from "./osc7";

describe("parseOsc7", () => {
  it("parses unix paths and decodes escapes", () => {
    expect(parseOsc7("file://host/home/me/my%20proj")).toBe("/home/me/my proj");
    expect(parseOsc7("file:///tmp")).toBe("/tmp");
  });
  it("handles Windows drive paths", () => {
    expect(parseOsc7("file://PC/C%3A/Users/me")).toBe("C:/Users/me");
    expect(parseOsc7("file://PC/C:/Users/me")).toBe("C:/Users/me");
  });
  it("rejects non-file URIs and bad escapes", () => {
    expect(parseOsc7("http://x/y")).toBeNull();
    expect(parseOsc7("file://host/%E0%A4%A")).toBeNull();
  });
});

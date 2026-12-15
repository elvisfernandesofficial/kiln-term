import { describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn(async () => null));
vi.mock("@tauri-apps/api/core", () => ({ invoke }));

import { loadState, resetLoadState } from "./storage";

describe("loadState", () => {
  it("reads the state file once however many times it is asked", async () => {
    resetLoadState();
    const [a, b] = await Promise.all([loadState(), loadState()]);
    expect(a).toBe(b);
    expect(invoke).toHaveBeenCalledTimes(1);
  });
});

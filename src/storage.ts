import { invoke } from "@tauri-apps/api/core";
import { initialState, sanitize, type AppState } from "./state";

export async function loadState(): Promise<AppState> {
  try {
    const text = await invoke<string | null>("state_load");
    if (text) {
      const state = sanitize(JSON.parse(text));
      if (state) return state;
    }
  } catch (e) {
    console.error("failed to load state", e);
  }
  return initialState();
}

export function saveState(state: AppState): Promise<void> {
  return invoke("state_save", { json: JSON.stringify(state, null, 2) });
}

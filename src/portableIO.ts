import { invoke } from "@tauri-apps/api/core";

export interface PickedFile {
  path: string;
  name: string;
  contents: string;
}

/** Opens the native save dialog. Resolves to the saved path, or null if cancelled. */
export const saveTextFile = (suggestedName: string, contents: string): Promise<string | null> =>
  invoke<string | null>("file_export", { suggestedName, contents });

/** Opens the native open dialog. Resolves to the file's text, or null if cancelled. */
export const openTextFile = (): Promise<PickedFile | null> => invoke<PickedFile | null>("file_import");

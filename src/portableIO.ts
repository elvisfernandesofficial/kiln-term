import { invoke } from "@tauri-apps/api/core";

export interface PickedFile {
  path: string;
  name: string;
  contents: string;
}

/** Opens the native save dialog. Resolves to the saved path, or null if cancelled. */
export const saveTextFile = (suggestedName: string, contents: string, title?: string): Promise<string | null> =>
  invoke<string | null>("file_export", { suggestedName, contents, title });

/** Opens the native open dialog. Resolves to the file's text, or null if cancelled. */
export const openTextFile = (title?: string): Promise<PickedFile | null> => invoke<PickedFile | null>("file_import", { title });

import { invoke } from "@tauri-apps/api/core";

export interface ShellInfo {
  id: string;
  name: string;
}

export interface ShellList {
  shells: ShellInfo[];
  defaultId: string;
}

/** Shells detected on this machine. `refresh` rescans (e.g. after installing WSL). */
export async function loadShells(refresh = false): Promise<ShellList> {
  try {
    return await invoke<ShellList>("shells_list", { refresh });
  } catch {
    return { shells: [], defaultId: "" };
  }
}

/** Display name for a shell id; unknown ids (e.g. a removed distro) show as-is. */
export function shellName(shells: ShellInfo[], id: string | undefined): string | undefined {
  if (!id) return undefined;
  return shells.find((s) => s.id === id)?.name ?? id.replace(/^wsl:/, "WSL: ");
}

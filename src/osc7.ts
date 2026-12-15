/**
 * Parse the payload of an OSC 7 sequence ("file://host/path") into a local path.
 * Returns null if it isn't a usable file URI. Windows drive paths
 * ("/C:/Users/me") are returned as "C:/Users/me".
 */
/**
 * Parse the payload of OSC 9;9 (ConEmu / Windows Terminal convention), which
 * cmd.exe emits from its PROMPT. The payload arrives as `9;<path>`; the path
 * may be quoted.
 */
export function parseOsc9(data: string): string | null {
  const m = /^9;(.+)$/s.exec(data.trim());
  if (!m) return null;
  const path = m[1].replace(/^"(.*)"$/, "$1");
  return path || null;
}

export function parseOsc7(data: string): string | null {
  const m = /^file:\/\/[^/]*(\/.*)$/.exec(data.trim());
  if (!m) return null;
  let path: string;
  try {
    path = decodeURIComponent(m[1]);
  } catch {
    return null;
  }
  if (/^\/[A-Za-z]:(\/|$)/.test(path)) path = path.slice(1);
  return path;
}

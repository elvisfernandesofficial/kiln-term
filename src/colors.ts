/** Accent colours for tabs and workspaces. Mid-tone so they read on all themes (checked in colors.test.ts). */
export const COLORS = [
  { id: "red", name: "Red", hex: "#e04d59" },
  { id: "orange", name: "Orange", hex: "#bf6b22" },
  { id: "yellow", name: "Yellow", hex: "#987f1b" },
  { id: "green", name: "Green", hex: "#1a934f" },
  { id: "teal", name: "Teal", hex: "#1c8f9c" },
  { id: "blue", name: "Blue", hex: "#3c7fdd" },
  { id: "purple", name: "Purple", hex: "#9b67e4" },
  { id: "pink", name: "Pink", hex: "#dd40a4" },
] as const;

export type ColorId = (typeof COLORS)[number]["id"];

export const isColorId = (v: unknown): v is ColorId => COLORS.some((c) => c.id === v);

export const colorHex = (id: string | undefined): string | undefined => COLORS.find((c) => c.id === id)?.hex;

function luminance(hex: string): number {
  const ch = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

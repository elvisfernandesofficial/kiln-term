import type { ITheme } from "@xterm/xterm";

export interface UiColors {
  bg: string;
  bg2: string;
  bg3: string;
  fg: string;
  dim: string;
  accent: string;
  border: string;
}

export interface Theme {
  id: string;
  name: string;
  ui: UiColors;
  terminal: ITheme;
}

const ansi = (c: string[], b: string[]): Partial<ITheme> => ({
  black: c[0], red: c[1], green: c[2], yellow: c[3], blue: c[4], magenta: c[5], cyan: c[6], white: c[7],
  brightBlack: b[0], brightRed: b[1], brightGreen: b[2], brightYellow: b[3],
  brightBlue: b[4], brightMagenta: b[5], brightCyan: b[6], brightWhite: b[7],
});

export const themes: Theme[] = [
  {
    id: "kiln-dark",
    name: "Kiln Dark",
    ui: { bg: "#16131a", bg2: "#1d1923", bg3: "#272230", fg: "#e8e3ee", dim: "#8d8498", accent: "#ff8a3d", border: "#2d2836" },
    terminal: {
      background: "#16131a", foreground: "#e8e3ee", cursor: "#ff8a3d", cursorAccent: "#16131a",
      selectionBackground: "#ff8a3d44",
      ...ansi(
        ["#2a2530", "#ff6b6b", "#8fd694", "#ffc857", "#6ea8fe", "#c792ea", "#5fd3d3", "#e8e3ee"],
        ["#5b5365", "#ff8787", "#a9e5ad", "#ffd98a", "#8dbcff", "#d9afff", "#85e6e6", "#ffffff"],
      ),
    },
  },
  {
    id: "kiln-light",
    name: "Kiln Light",
    ui: { bg: "#faf7f2", bg2: "#f0ebe3", bg3: "#e6dfd4", fg: "#2b2530", dim: "#7a7183", accent: "#d9600f", border: "#ddd5c9" },
    terminal: {
      background: "#faf7f2", foreground: "#2b2530", cursor: "#d9600f", cursorAccent: "#faf7f2",
      selectionBackground: "#d9600f33",
      ...ansi(
        ["#2b2530", "#c0392b", "#2e8b57", "#b8860b", "#2a6fdb", "#8e44ad", "#16898f", "#d9d2c7"],
        ["#6b6273", "#e74c3c", "#3cb371", "#d4a017", "#4a8cf0", "#a569bd", "#1fb0b8", "#ffffff"],
      ),
    },
  },
  {
    id: "dracula",
    name: "Dracula",
    ui: { bg: "#282a36", bg2: "#21222c", bg3: "#343746", fg: "#f8f8f2", dim: "#8b92b8", accent: "#bd93f9", border: "#3a3d4f" },
    terminal: {
      background: "#282a36", foreground: "#f8f8f2", cursor: "#f8f8f2", cursorAccent: "#282a36",
      selectionBackground: "#44475a",
      ...ansi(
        ["#21222c", "#ff5555", "#50fa7b", "#f1fa8c", "#bd93f9", "#ff79c6", "#8be9fd", "#f8f8f2"],
        ["#6272a4", "#ff6e6e", "#69ff94", "#ffffa5", "#d6acff", "#ff92df", "#a4ffff", "#ffffff"],
      ),
    },
  },
  {
    id: "nord",
    name: "Nord",
    ui: { bg: "#2e3440", bg2: "#272c36", bg3: "#3b4252", fg: "#d8dee9", dim: "#8a94a8", accent: "#88c0d0", border: "#434c5e" },
    terminal: {
      background: "#2e3440", foreground: "#d8dee9", cursor: "#d8dee9", cursorAccent: "#2e3440",
      selectionBackground: "#434c5e",
      ...ansi(
        ["#3b4252", "#bf616a", "#a3be8c", "#ebcb8b", "#81a1c1", "#b48ead", "#88c0d0", "#e5e9f0"],
        ["#4c566a", "#bf616a", "#a3be8c", "#ebcb8b", "#81a1c1", "#b48ead", "#8fbcbb", "#eceff4"],
      ),
    },
  },
  {
    id: "solarized-dark",
    name: "Solarized Dark",
    ui: { bg: "#002b36", bg2: "#00252f", bg3: "#073642", fg: "#93a1a1", dim: "#657b83", accent: "#b58900", border: "#0a4150" },
    terminal: {
      background: "#002b36", foreground: "#93a1a1", cursor: "#93a1a1", cursorAccent: "#002b36",
      selectionBackground: "#073642",
      ...ansi(
        ["#073642", "#dc322f", "#859900", "#b58900", "#268bd2", "#d33682", "#2aa198", "#eee8d5"],
        ["#586e75", "#cb4b16", "#586e75", "#657b83", "#839496", "#6c71c4", "#93a1a1", "#fdf6e3"],
      ),
    },
  },
];

export const defaultThemeId = "kiln-dark";

export function getTheme(id: string): Theme {
  return themes.find((t) => t.id === id) ?? themes[0];
}

export function applyUiTheme(theme: Theme): void {
  const root = document.documentElement.style;
  const { ui } = theme;
  root.setProperty("--bg", ui.bg);
  root.setProperty("--bg-2", ui.bg2);
  root.setProperty("--bg-3", ui.bg3);
  root.setProperty("--fg", ui.fg);
  root.setProperty("--dim", ui.dim);
  root.setProperty("--accent", ui.accent);
  root.setProperty("--border", ui.border);
}

import {
  BookOpen, Box, Bot, Briefcase, Bug, Cloud, Code, Coffee, Cpu, Database, Flame, FlaskConical, Folder, GitBranch,
  Globe, Hammer, Heart, House, KeyRound, Layers, Leaf, Lock, Monitor, Music, Network, Package, Palette, Rocket,
  Server, Settings, Shield, Star, Terminal, Wrench, Zap, type LucideIcon,
} from "lucide-react";

/**
 * Built-in icons (Lucide, ISC licence, see THIRD_PARTY_NOTICES.md). Only the icons listed here are
 * bundled. A stored icon is either one of these ids or a single emoji.
 */
export const ICONS: Record<string, { name: string; Icon: LucideIcon }> = {
  terminal: { name: "Terminal", Icon: Terminal },
  server: { name: "Server", Icon: Server },
  code: { name: "Code", Icon: Code },
  database: { name: "Database", Icon: Database },
  "git-branch": { name: "Git branch", Icon: GitBranch },
  globe: { name: "Globe", Icon: Globe },
  package: { name: "Package", Icon: Package },
  rocket: { name: "Rocket", Icon: Rocket },
  bug: { name: "Bug", Icon: Bug },
  flame: { name: "Flame", Icon: Flame },
  folder: { name: "Folder", Icon: Folder },
  cloud: { name: "Cloud", Icon: Cloud },
  shield: { name: "Shield", Icon: Shield },
  cpu: { name: "CPU", Icon: Cpu },
  wrench: { name: "Wrench", Icon: Wrench },
  book: { name: "Book", Icon: BookOpen },
  music: { name: "Music", Icon: Music },
  star: { name: "Star", Icon: Star },
  heart: { name: "Heart", Icon: Heart },
  zap: { name: "Zap", Icon: Zap },
  lock: { name: "Lock", Icon: Lock },
  key: { name: "Key", Icon: KeyRound },
  layers: { name: "Layers", Icon: Layers },
  palette: { name: "Palette", Icon: Palette },
  hammer: { name: "Hammer", Icon: Hammer },
  box: { name: "Box", Icon: Box },
  home: { name: "Home", Icon: House },
  briefcase: { name: "Briefcase", Icon: Briefcase },
  flask: { name: "Flask", Icon: FlaskConical },
  monitor: { name: "Monitor", Icon: Monitor },
  network: { name: "Network", Icon: Network },
  settings: { name: "Settings", Icon: Settings },
  bot: { name: "Bot", Icon: Bot },
  leaf: { name: "Leaf", Icon: Leaf },
  coffee: { name: "Coffee", Icon: Coffee },
};

export const ICON_IDS = Object.keys(ICONS);

/** A small grid of common emoji; any other emoji can be typed or pasted. */
export const EMOJI = [
  "🔥", "🚀", "⚡", "🛠️", "🐛", "📦", "🌐", "☁️", "🔒", "🧪", "🧠", "🤖",
  "💻", "📁", "📝", "📊", "🎵", "🎮", "🏠", "💼", "⭐", "❤️", "🌱", "🐍",
  "🦀", "🐳", "🍎", "🐧", "🪟", "☕", "🎯", "✅",
];

/** Returns a valid icon (built-in id or one emoji) or undefined. */
export function sanitizeIcon(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  if (Object.prototype.hasOwnProperty.call(ICONS, v)) return v;
  const s = v.trim();
  if (!s || s.length > 32) return undefined;
  if (/[\p{L}\p{N}\s]/u.test(s.replace(/[\u{1F1E6}-\u{1F1FF}]/gu, ""))) return undefined;
  if (!/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]/u.test(s)) return undefined;
  const seg = (Intl as { Segmenter?: new (l?: string, o?: object) => { segment(s: string): Iterable<unknown> } }).Segmenter;
  if (seg && [...new seg(undefined, { granularity: "grapheme" }).segment(s)].length !== 1) return undefined;
  return s;
}

/** Renders a stored icon at `size` px. Built-in icons take the surrounding text colour. */
export function Icon({ id, size = 14, className }: { id?: string; size?: number; className?: string }) {
  const icon = sanitizeIcon(id);
  if (!icon) return null;
  const built = ICONS[icon];
  const cls = `kicon${className ? ` ${className}` : ""}`;
  if (built)
    return <built.Icon className={cls} size={size} strokeWidth={2} aria-hidden data-icon={icon} />;
  return (
    <span className={`${cls} kicon-emoji`} style={{ fontSize: size, width: size, height: size, lineHeight: `${size}px` }} aria-hidden data-icon={icon}>
      {icon}
    </span>
  );
}

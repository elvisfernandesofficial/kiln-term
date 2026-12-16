import {
  Activity, AppWindow, Archive, ArrowLeftRight, Atom, Bell, BookOpen, Bot, Box, Boxes, Braces, Brain,
  BrainCircuit, Briefcase, Brush, Bug, Cable, Camera, ChartBar, ChartLine, CircleCheck, Cloud, CloudUpload,
  Code, Coffee, Component, Container, Cpu, Database, DatabaseZap, Earth, Eye, FileCode, FileCog, FileText,
  Film, Fingerprint, Flame, FlaskConical, Folder, Gauge, GitBranch, GitCommitHorizontal, GitMerge,
  GitPullRequest, Globe, Hammer, HardDrive, Heart, House, Image, Inbox, KeyRound, Layers, LayoutDashboard,
  Leaf, ListChecks, Lock, MemoryStick, Monitor, MousePointerClick, Music, Network, NotebookPen, Package,
  Paintbrush, Palette, PenTool, Pipette, Play, Plug, Radio, RefreshCw, Rocket, Route, Router, ScrollText, Send,
  Server, Settings, Shapes, Shield, ShieldAlert, ShieldCheck, SlidersHorizontal, Smartphone, Sparkles, Star,
  Table, Terminal, TestTube, Type, Waypoints, Webhook, Workflow, Wrench, Zap, type LucideIcon,
} from "lucide-react";

/**
 * Built-in icons, all from Lucide (ISC licence, see THIRD_PARTY_NOTICES.md). Only the icons listed here are
 * bundled; no brand or trademark logos. A stored icon is either one of these ids or a single emoji.
 * `cat` groups them in the picker, `kw` are extra search words.
 */
export const ICON_CATEGORIES = ["General", "Frontend", "Backend & API", "Data", "Cloud & CDN", "DevOps", "Testing", "Security", "Docs", "Art & Design", "AI & ML", "Config & Monitoring"] as const;
export type IconCategory = (typeof ICON_CATEGORIES)[number];

export const ICONS: Record<string, { name: string; Icon: LucideIcon; cat: IconCategory; kw: string }> = {
  terminal: { name: "Terminal", Icon: Terminal, cat: "General", kw: "shell console cli" },
  code: { name: "Code", Icon: Code, cat: "General", kw: "dev source" },
  folder: { name: "Folder", Icon: Folder, cat: "General", kw: "directory project" },
  flame: { name: "Flame", Icon: Flame, cat: "General", kw: "fire kiln" },
  star: { name: "Star", Icon: Star, cat: "General", kw: "favourite" },
  heart: { name: "Heart", Icon: Heart, cat: "General", kw: "love" },
  zap: { name: "Zap", Icon: Zap, cat: "General", kw: "fast lightning power" },
  box: { name: "Box", Icon: Box, cat: "General", kw: "cube" },
  home: { name: "Home", Icon: House, cat: "General", kw: "house" },
  briefcase: { name: "Briefcase", Icon: Briefcase, cat: "General", kw: "work job" },
  cpu: { name: "CPU", Icon: Cpu, cat: "General", kw: "processor hardware" },
  music: { name: "Music", Icon: Music, cat: "General", kw: "audio" },
  leaf: { name: "Leaf", Icon: Leaf, cat: "General", kw: "plant green" },
  coffee: { name: "Coffee", Icon: Coffee, cat: "General", kw: "java break" },
  layout: { name: "Layout", Icon: LayoutDashboard, cat: "Frontend", kw: "ui dashboard page" },
  component: { name: "Component", Icon: Component, cat: "Frontend", kw: "react vue widget" },
  window: { name: "App window", Icon: AppWindow, cat: "Frontend", kw: "browser web app" },
  monitor: { name: "Monitor", Icon: Monitor, cat: "Frontend", kw: "screen display" },
  layers: { name: "Layers", Icon: Layers, cat: "Frontend", kw: "stack css" },
  type: { name: "Typography", Icon: Type, cat: "Frontend", kw: "font text css" },
  click: { name: "Interaction", Icon: MousePointerClick, cat: "Frontend", kw: "click ux" },
  braces: { name: "Braces", Icon: Braces, cat: "Frontend", kw: "json javascript typescript" },
  "file-code": { name: "Source file", Icon: FileCode, cat: "Frontend", kw: "html jsx tsx" },
  mobile: { name: "Mobile", Icon: Smartphone, cat: "Frontend", kw: "phone ios android app" },
  server: { name: "Server", Icon: Server, cat: "Backend & API", kw: "backend host" },
  api: { name: "API", Icon: Webhook, cat: "Backend & API", kw: "rest endpoint webhook" },
  plug: { name: "Plug", Icon: Plug, cat: "Backend & API", kw: "integration plugin" },
  route: { name: "Route", Icon: Route, cat: "Backend & API", kw: "router path" },
  exchange: { name: "Request / response", Icon: ArrowLeftRight, cat: "Backend & API", kw: "http rpc" },
  send: { name: "Send", Icon: Send, cat: "Backend & API", kw: "request post" },
  cable: { name: "Cable", Icon: Cable, cat: "Backend & API", kw: "connection" },
  queue: { name: "Queue", Icon: Inbox, cat: "Backend & API", kw: "message broker jobs" },
  waypoints: { name: "Microservices", Icon: Waypoints, cat: "Backend & API", kw: "services graph" },
  database: { name: "Database", Icon: Database, cat: "Data", kw: "db sql" },
  "database-zap": { name: "Cache", Icon: DatabaseZap, cat: "Data", kw: "redis fast memory" },
  memory: { name: "Memory", Icon: MemoryStick, cat: "Data", kw: "ram cache" },
  storage: { name: "Storage", Icon: HardDrive, cat: "Data", kw: "disk volume" },
  table: { name: "Table", Icon: Table, cat: "Data", kw: "sql rows" },
  chart: { name: "Analytics", Icon: ChartBar, cat: "Data", kw: "stats metrics" },
  archive: { name: "Archive", Icon: Archive, cat: "Data", kw: "backup" },
  cloud: { name: "Cloud", Icon: Cloud, cat: "Cloud & CDN", kw: "hosting" },
  "cloud-upload": { name: "Cloud upload", Icon: CloudUpload, cat: "Cloud & CDN", kw: "deploy upload" },
  cdn: { name: "CDN", Icon: Earth, cat: "Cloud & CDN", kw: "edge global network content delivery" },
  globe: { name: "Globe", Icon: Globe, cat: "Cloud & CDN", kw: "web internet" },
  radio: { name: "Edge", Icon: Radio, cat: "Cloud & CDN", kw: "broadcast" },
  router: { name: "Router", Icon: Router, cat: "Cloud & CDN", kw: "network gateway" },
  network: { name: "Network", Icon: Network, cat: "Cloud & CDN", kw: "lan topology" },
  container: { name: "Container", Icon: Container, cat: "Cloud & CDN", kw: "docker kubernetes" },
  boxes: { name: "Cluster", Icon: Boxes, cat: "Cloud & CDN", kw: "kubernetes pods" },
  "git-branch": { name: "Git branch", Icon: GitBranch, cat: "DevOps", kw: "git" },
  "git-merge": { name: "Git merge", Icon: GitMerge, cat: "DevOps", kw: "git" },
  "pull-request": { name: "Pull request", Icon: GitPullRequest, cat: "DevOps", kw: "git pr review" },
  commit: { name: "Commit", Icon: GitCommitHorizontal, cat: "DevOps", kw: "git" },
  pipeline: { name: "Pipeline", Icon: Workflow, cat: "DevOps", kw: "ci cd build workflow" },
  build: { name: "Build", Icon: Hammer, cat: "DevOps", kw: "compile hammer" },
  package: { name: "Package", Icon: Package, cat: "DevOps", kw: "npm release" },
  rocket: { name: "Rocket", Icon: Rocket, cat: "DevOps", kw: "deploy launch" },
  refresh: { name: "Sync", Icon: RefreshCw, cat: "DevOps", kw: "update loop" },
  play: { name: "Run", Icon: Play, cat: "DevOps", kw: "start execute" },
  bug: { name: "Bug", Icon: Bug, cat: "Testing", kw: "debug" },
  "test-tube": { name: "Test", Icon: TestTube, cat: "Testing", kw: "unit tests" },
  flask: { name: "Flask", Icon: FlaskConical, cat: "Testing", kw: "experiment lab" },
  check: { name: "Passing", Icon: CircleCheck, cat: "Testing", kw: "ok done" },
  checklist: { name: "Checklist", Icon: ListChecks, cat: "Testing", kw: "qa todo" },
  shield: { name: "Shield", Icon: Shield, cat: "Security", kw: "protect" },
  "shield-check": { name: "Verified", Icon: ShieldCheck, cat: "Security", kw: "secure audit" },
  "shield-alert": { name: "Alert", Icon: ShieldAlert, cat: "Security", kw: "vulnerability" },
  lock: { name: "Lock", Icon: Lock, cat: "Security", kw: "private" },
  key: { name: "Key", Icon: KeyRound, cat: "Security", kw: "secrets password" },
  fingerprint: { name: "Fingerprint", Icon: Fingerprint, cat: "Security", kw: "auth identity" },
  book: { name: "Book", Icon: BookOpen, cat: "Docs", kw: "documentation" },
  "file-text": { name: "Document", Icon: FileText, cat: "Docs", kw: "readme markdown" },
  notes: { name: "Notes", Icon: NotebookPen, cat: "Docs", kw: "journal" },
  logs: { name: "Logs", Icon: ScrollText, cat: "Docs", kw: "log output" },
  palette: { name: "Palette", Icon: Palette, cat: "Art & Design", kw: "colour paint" },
  brush: { name: "Brush", Icon: Brush, cat: "Art & Design", kw: "paint art" },
  paintbrush: { name: "Paintbrush", Icon: Paintbrush, cat: "Art & Design", kw: "paint art" },
  "pen-tool": { name: "Pen tool", Icon: PenTool, cat: "Art & Design", kw: "vector illustration" },
  image: { name: "Image", Icon: Image, cat: "Art & Design", kw: "picture assets" },
  shapes: { name: "Shapes", Icon: Shapes, cat: "Art & Design", kw: "geometry design" },
  pipette: { name: "Colour picker", Icon: Pipette, cat: "Art & Design", kw: "eyedropper" },
  camera: { name: "Camera", Icon: Camera, cat: "Art & Design", kw: "photo" },
  film: { name: "Film", Icon: Film, cat: "Art & Design", kw: "video motion" },
  sparkles: { name: "Sparkles", Icon: Sparkles, cat: "Art & Design", kw: "magic effects" },
  bot: { name: "Bot", Icon: Bot, cat: "AI & ML", kw: "assistant robot" },
  brain: { name: "Brain", Icon: Brain, cat: "AI & ML", kw: "ml model" },
  "brain-circuit": { name: "Neural net", Icon: BrainCircuit, cat: "AI & ML", kw: "ai ml training" },
  atom: { name: "Atom", Icon: Atom, cat: "AI & ML", kw: "science research" },
  settings: { name: "Settings", Icon: Settings, cat: "Config & Monitoring", kw: "gear preferences" },
  wrench: { name: "Wrench", Icon: Wrench, cat: "Config & Monitoring", kw: "tools fix" },
  sliders: { name: "Config", Icon: SlidersHorizontal, cat: "Config & Monitoring", kw: "options tuning" },
  "file-cog": { name: "Config file", Icon: FileCog, cat: "Config & Monitoring", kw: "yaml env toml" },
  activity: { name: "Activity", Icon: Activity, cat: "Config & Monitoring", kw: "monitoring health" },
  gauge: { name: "Gauge", Icon: Gauge, cat: "Config & Monitoring", kw: "performance metrics" },
  eye: { name: "Watch", Icon: Eye, cat: "Config & Monitoring", kw: "observe monitor" },
  bell: { name: "Alerts", Icon: Bell, cat: "Config & Monitoring", kw: "notifications pager" },
  "chart-line": { name: "Trends", Icon: ChartLine, cat: "Config & Monitoring", kw: "graph observability" },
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

/** Icon ids matching a search text (name, id, category or keywords), grouped by category in display order. */
export function searchIcons(q: string): { cat: IconCategory; ids: string[] }[] {
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  return ICON_CATEGORIES.map((cat) => ({
    cat,
    ids: ICON_IDS.filter((id) => {
      const i = ICONS[id];
      if (i.cat !== cat) return false;
      const hay = `${id} ${i.name} ${i.cat} ${i.kw}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    }),
  })).filter((g) => g.ids.length > 0);
}

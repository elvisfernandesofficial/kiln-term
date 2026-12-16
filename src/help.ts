import { ACTIONS } from "./settings";

/**
 * Offline help. Every answer is bundled here; nothing is fetched.
 *
 * Shortcuts are never typed into the text. A topic lists action ids and the
 * panel looks up the live key (including the user's own rebinds) from
 * settings.ts, so they cannot go stale. Buttons name a command id; help.test.ts
 * fails if an id is not a real action or a registered extra command, and if a
 * keyboard action is not covered by any topic.
 */

/** Commands that are not keyboard actions but that help buttons can run. App.tsx must implement each one (its table is typed on this list). */
export const EXTRA_COMMANDS = {
  "snippets.manage": "Manage snippets…",
  "ssh.manage": "SSH profiles…",
  "ws.export": "Export current workspace…",
  "ws.exportAll": "Export all workspaces…",
  "ws.import": "Import workspace…",
  "ws.rename": "Rename current workspace",
  "ws.icon": "Set icon for current workspace…",
  "tab.icon": "Set icon for current tab…",
  "ws.art": "Set background for current workspace…",
  "pane.art": "Set background for current terminal…",
  "startup.set": "Set startup command for current pane…",
  "tab.duplicate": "Duplicate current tab",
  "update.check": "Check for updates…",
  "debug.log": "Show debug log location",
} as const;
export type ExtraCommandId = keyof typeof EXTRA_COMMANDS;

export const isExtraCommand = (id: string): id is ExtraCommandId => id in EXTRA_COMMANDS;

export interface HelpAction {
  /** An id from ACTIONS or EXTRA_COMMANDS. */
  command: string;
  /** Button text; defaults to the command's own title. */
  label?: string;
}

export interface HelpTopic {
  id: string;
  title: string;
  /** Words people might type that are not in the title or text. */
  keywords: string;
  /** Plain-words answer. Paragraphs are separated by a blank line. */
  body: string;
  /** Keyboard actions to show with their current keys. */
  shortcuts?: string[];
  actions?: HelpAction[];
}

export const commandTitle = (id: string): string =>
  ACTIONS.find((a) => a.id === id)?.title ?? (isExtraCommand(id) ? EXTRA_COMMANDS[id] : id);

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "start",
    title: "Getting started",
    keywords: "begin first intro basics new user tour overview what is kiln",
    body:
      "Kiln keeps your terminals organised. A workspace is a group of related work, like one project. Each workspace has tabs, and each tab can be split into panes. Everything is saved automatically, and every new tab opens in the folder you were last in.\n\nThe quickest way to find anything is the command palette: open it and type what you want to do.",
    shortcuts: ["palette.open", "help.open", "tab.new", "workspace.new"],
    actions: [{ command: "palette.open" }],
  },
  {
    id: "palette",
    title: "Command palette",
    keywords: "search find command run action quick everything menu",
    body: "The palette lists every action in Kiln, plus your workspaces, tabs, themes and saved SSH servers. Type a few letters, use the arrow keys, press Enter.",
    shortcuts: ["palette.open"],
    actions: [{ command: "palette.open" }],
  },
  {
    id: "workspaces",
    title: "Workspaces",
    keywords: "project group save switch sessions sidebar delete duplicate reorder drag",
    body:
      "A workspace is a saved group of tabs for one project. Create as many as you like and switch between them in the sidebar. Each one remembers its tabs, split layout and folders, even after you close Kiln. Drag workspaces in the sidebar to reorder them, or right-click one for rename, duplicate, colour, icon and more. The × on a workspace closes it (it moves to Saved workspaces, nothing is lost). To get rid of a workspace for good, close it first, then use the trash icon on it under Saved workspaces.",
    shortcuts: ["workspace.new", "workspace.next", "workspace.prev"],
    actions: [{ command: "workspace.new" }, { command: "ws.rename" }],
  },
  {
    id: "saved-workspaces",
    title: "Closing and saved workspaces",
    keywords: "close save saved reopen restore archive hide stop quit exit delete remove running processes warning keep later",
    body:
      "Closing a workspace stops its terminals and takes it out of the main list, but keeps it saved: its tabs, split panes, folders, icons, colours, backgrounds, startup commands and SSH panes. Find it again under Saved workspaces in the sidebar, or search for it in the command palette. Opening it starts fresh terminals in the same folders, and runs its startup commands if they are allowed.\n\nIf a program is still running in the workspace (a server, a build, an SSH session), Kiln lists it first and only stops it when you confirm. Closing is the × button on a workspace (or its right-click menu). Deleting is a separate step: the trash icon on a saved workspace removes it for good, after a confirmation that names it. It cannot be undone.\n\nQuitting Kiln does not close anything: workspaces that are open come back open next time, and saved ones stay saved. Saved workspaces are included when you export all workspaces.",
    shortcuts: ["workspace.close", "workspace.saved"],
    actions: [{ command: "workspace.close" }, { command: "workspace.saved" }, { command: "ws.exportAll" }],
  },
  {
    id: "tabs",
    title: "Tabs",
    keywords: "terminal new close rename move reorder duplicate drag switch",
    body:
      "Each tab is one terminal (or several, if you split it). Drag a tab to reorder it, double-click or press the rename key to rename it, and right-click for more options such as colour and icon.",
    shortcuts: ["tab.new", "tab.newApi", "tab.close", "tab.rename", "tab.next", "tab.prev", "tab.moveLeft", "tab.moveRight"],
    actions: [{ command: "tab.new" }, { command: "tab.duplicate" }],
  },
  {
    id: "api-client",
    title: "API client tab",
    keywords: "openapi swagger yaml import http rest request postman insomnia endpoint curl json environment variable headers body response api test",
    body:
      "An API tab sends web requests and shows the answers, so you do not need a separate tool. Save the requests you use as endpoints on the left, open one to read or change it, and press Run. Answers pile up as cards on the right. You can also type a quick request in the bar at the bottom, such as GET /users, or paste a curl command.\n\nEnvironments hold values such as baseUrl for each place you talk to (local, staging, production). Make as many as you like. Use a value in any address, header or body by writing it in double curly braces. Click any value in an answer to save it as a variable.\n\nImport brings in requests from an OpenAPI file (json or yaml), a Postman collection or environment, or pasted curl commands. Link an OpenAPI file and Kiln follows it read-only: endpoints, docs and servers update when the file changes, and your own notes and edits stay. If Kiln finds openapi.yaml or swagger.json in your workspace folder it offers to load it.\n\nAuth lets you sign in as someone: no auth, bearer token, basic, or API key. Add several identities and switch with the \"as\" menu. Tokens, passwords and any variable you lock with the padlock are kept in your computer's keychain, never in the saved workspace or in exported files.\n\nEverything in the tab is saved with its workspace. Exports leave out secrets and past results. The tab can sit in a split next to a terminal like any other pane.",
    shortcuts: ["tab.newApi"],
    actions: [{ command: "tab.newApi" }],
  },
  {
    id: "last-folder",
    title: "Opening in the last folder",
    keywords: "directory cwd restore remember path where working folder cd home reopen restart",
    body:
      "New tabs open in the folder you last visited, and tabs come back in their own folders when you reopen Kiln. Kiln learns the folder from a small hook it adds to your shell (bash, zsh, fish, PowerShell, Command Prompt, Git Bash and WSL are supported). Shells it cannot hook, such as sh or nushell, reopen in your home folder. If a folder no longer exists, the terminal starts in your home folder instead.",
    actions: [{ command: "debug.log" }],
  },
  {
    id: "panes",
    title: "Split panes",
    keywords: "split divide side by side two terminals vertical horizontal resize focus close pane",
    body:
      "Split a tab to see several terminals at once. Each pane has its own shell and folder, and a new pane starts in the folder of the pane you split. Drag the divider between panes to resize them. Move between panes with the focus keys.",
    shortcuts: ["pane.splitRight", "pane.splitDown", "pane.close", "pane.focusLeft", "pane.focusRight", "pane.focusUp", "pane.focusDown"],
    actions: [{ command: "pane.splitRight" }, { command: "pane.splitDown" }],
  },
  {
    id: "shells",
    title: "Choosing a shell",
    keywords: "powershell cmd bash zsh fish wsl git bash pwsh default which shell command prompt",
    body:
      "Each terminal remembers its own shell. Use the small arrow next to the + button, right-click a tab, or search the palette for \"New terminal with\" to pick one. Choose the shell used by plain new tabs in Settings. Kiln finds PowerShell, Command Prompt, Git Bash and WSL on Windows, and bash, zsh, fish and others elsewhere.",
    actions: [{ command: "settings.open", label: "Open settings to set the default shell" }],
  },
  {
    id: "themes",
    title: "Themes and colours",
    keywords: "theme dark light colour color appearance look style palette scheme change picker",
    body:
      "Pick a theme in Settings, or search the palette for \"Theme:\" and choose one. You can also give any tab or workspace an accent colour from its right-click menu, which helps you tell them apart at a glance.",
    actions: [{ command: "settings.open", label: "Open the theme picker" }],
  },
  {
    id: "font",
    title: "Font size",
    keywords: "text bigger smaller zoom size larger small big readable",
    body: "Make the terminal text larger or smaller. The change is saved.",
    shortcuts: ["font.increase", "font.decrease"],
    actions: [{ command: "font.increase" }, { command: "font.decrease" }],
  },
  {
    id: "backgrounds",
    title: "Line-art backgrounds",
    keywords: "background wallpaper pattern art picture image decoration scene opacity",
    body:
      "Give a workspace or a single terminal a subtle line-art background. Choose it from the right-click menu or the buttons below. The strength of all backgrounds is set in Settings.",
    actions: [{ command: "ws.art" }, { command: "pane.art" }],
  },
  {
    id: "icons",
    title: "Icons for workspaces and tabs",
    keywords: "icon symbol emoji picture badge logo sidebar mark",
    body: "Add a small icon to a workspace or tab to make it easy to spot, especially when the sidebar is collapsed to icons.",
    actions: [{ command: "ws.icon" }, { command: "tab.icon" }],
  },
  {
    id: "sidebar",
    title: "Sidebar",
    keywords: "hide show collapse expand narrow icons rail workspaces list panel",
    body: "The sidebar lists your workspaces. Collapse it to a narrow row of icons, or hide it completely for more room.",
    shortcuts: ["sidebar.collapse", "sidebar.toggle"],
    actions: [{ command: "sidebar.collapse" }, { command: "sidebar.toggle" }],
  },
  {
    id: "find",
    title: "Search inside the terminal",
    keywords: "find scrollback output text look for search previous output grep highlight",
    body: "Search everything printed in the current terminal. Press Enter to jump to the next match.",
    shortcuts: ["find.open"],
    actions: [{ command: "find.open" }],
  },
  {
    id: "history",
    title: "Command history",
    keywords: "previous commands earlier typed ran again recall search history reuse",
    body:
      "Search the commands you have run before. Enter puts the command at your prompt so you can edit it, and Ctrl or Cmd with Enter runs it straight away. History is stored only on your computer.",
    shortcuts: ["history.open"],
    actions: [{ command: "history.open" }],
  },
  {
    id: "snippets",
    title: "Snippets (saved commands)",
    keywords: "save saved saving commands shortcut macro template alias favourite favorite reuse insert",
    body:
      "Save commands you type often and insert them in one step. The picker puts the snippet at your prompt so you can edit it, or runs it straight away with Ctrl or Cmd plus Enter. Snippets can be exported to a file and imported again. Importing never runs anything.",
    shortcuts: ["snippets.open"],
    actions: [{ command: "snippets.manage" }, { command: "snippets.open", label: "Insert a snippet" }],
  },
  {
    id: "ssh",
    title: "SSH profiles",
    keywords: "ssh server remote connect host login key jump bastion password machine",
    body:
      "Save servers you connect to, then open them in a tab or split pane. Kiln runs the ssh program on your computer, so your ssh config, agent and known hosts all work. Kiln never stores passwords or key passphrases. If the server asks, you type it in the terminal.",
    actions: [{ command: "ssh.manage" }],
  },
  {
    id: "startup",
    title: "Startup commands",
    keywords: "autorun automatically run on open start npm dev server cd command launch initial",
    body:
      "A startup command is typed into a terminal as soon as its shell is ready, for example to go to a folder and start a dev server. Terminals that have one show a lightning marker. They run for new tabs and splits, and only when Kiln reopens your last session if you turn that on in Settings. Commands that came from an imported file stay blocked until you review and allow them.",
    actions: [{ command: "startup.set" }],
  },
  {
    id: "export",
    title: "Export and import workspaces",
    keywords: "backup share move computer transfer file json save load restore copy",
    body:
      "Export a workspace to a file to back it up or move it to another computer. Importing shows a preview first and changes nothing until you confirm. The file contains folder paths and any startup commands, so check it before you share it.",
    actions: [{ command: "ws.export" }, { command: "ws.exportAll" }, { command: "ws.import" }],
  },
  {
    id: "processes",
    title: "See what is running (processes, CPU, memory, disk)",
    keywords: "task manager monitor process cpu ram memory disk usage storage space stop kill end busy slow running programs performance htop top",
    body:
      "The processes window shows what is running on your computer right now, with total CPU, memory and disk space at the top. The programs that Kiln started come first, grouped by workspace, tab and pane: each terminal's shell and everything it launched, such as a dev server. Below them are the other programs on the computer, which you can search and sort by CPU or memory.\n\nYou can stop a program that Kiln started. Kiln asks you to confirm first, and it never offers to stop anything it did not start. Everything is read on your computer and nothing is sent anywhere. It only refreshes while the window is open.",
    shortcuts: ["processes.open"],
    actions: [{ command: "processes.open" }],
  },
  {
    id: "keys",
    title: "Change keyboard shortcuts",
    keywords: "keybinding hotkey rebind remap custom keys shortcut change reset unbind",
    body: "Every shortcut can be changed on the keyboard shortcuts page. Click a key, press the new combination, and the old one stops working. Kiln warns you when a key is already used or when the terminal needs it (like the key that stops a running command), and it will not let you take keys that would break the terminal. You can reset one shortcut or all of them, search the list, and export or import your shortcuts as a file. The cogwheel in the tab bar opens a menu with every command in the palette.",
    shortcuts: ["settings.open"],
    actions: [{ command: "shortcuts.open", label: "Open keyboard shortcuts" }],
  },
  {
    id: "updates",
    title: "Updates",
    keywords: "upgrade new version latest release download install automatic check",
    body:
      "Kiln checks GitHub for new versions in the background and shows a banner. It never restarts on its own and asks before closing your terminals. Turn the automatic check off in Settings, or check by hand.",
    actions: [{ command: "update.check" }, { command: "settings.open" }],
  },
  {
    id: "privacy",
    title: "Privacy",
    keywords: "data collect telemetry tracking private offline network send secure safe passwords",
    body:
      "Kiln does not collect usage data. Your workspaces, history and snippets are stored on your computer. The only network request Kiln makes on its own is the update check, which you can turn off in Settings. This help panel works fully offline.",
    actions: [{ command: "settings.open" }],
  },
  {
    id: "trouble",
    title: "Something is not working",
    keywords: "problem bug broken error blank crash fix help log debug report issue wrong stuck",
    body:
      "If a terminal is blank, opens in the wrong folder or will not start, the debug log usually says why. Search the palette for \"Show debug log location\" and the path is printed in your terminal. You can report a problem on the project's GitHub page and attach that log.",
    actions: [{ command: "debug.log" }],
  },
];

const STOP = new Set(
  "a an and are as at be can do does for from how i in is it its me my of on or the to what where when which why with you your should would could there this that into about get got use lot".split(" "),
);

/** Lower-case words, with simple endings removed so "splitting" finds "split". */
export function tokenize(text: string): string[] {
  const words = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return words.filter((w) => !STOP.has(w)).map(stem);
}

function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ing")) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("es")) w = w.slice(0, -2);
  else if (w.length > 3 && w.endsWith("s")) w = w.slice(0, -1);
  else if (w.length > 4 && w.endsWith("ed")) w = w.slice(0, -2);
  if (w.length > 3 && /(.)\1$/.test(w)) w = w.slice(0, -1); // split(t)ing -> split
  return w;
}

const near = (a: string, b: string) => a === b || (a.length >= 4 && b.startsWith(a)) || (b.length >= 4 && a.startsWith(b));

/** Rank topics for a question. Returns only topics that matched, best first. */
export function searchHelp(query: string, topics: HelpTopic[] = HELP_TOPICS): HelpTopic[] {
  const q = tokenize(query);
  if (q.length === 0) return topics;
  const scored: { t: HelpTopic; score: number }[] = [];
  for (const t of topics) {
    const title = tokenize(t.title);
    const keys = tokenize(t.keywords);
    const body = tokenize(t.body);
    const cmds = tokenize([...(t.shortcuts ?? []), ...(t.actions ?? []).map((a) => a.label ?? "")].map(commandTitle).join(" "));
    let score = 0;
    let hit = 0;
    for (const w of q) {
      let s = 0;
      if (title.some((x) => near(w, x))) s += 5;
      if (keys.some((x) => near(w, x))) s += 4;
      if (cmds.some((x) => near(w, x))) s += 3;
      if (body.some((x) => near(w, x))) s += 1;
      if (s) hit++;
      score += s;
    }
    if (hit === 0) continue;
    score += (hit / q.length) * 4; // reward topics that explain the whole question
    scored.push({ t, score });
  }
  scored.sort((a, b) => b.score - a.score);
  // Drop weak side-matches so the list stays about the question.
  const floor = scored.length ? scored[0].score * 0.4 : 0;
  return scored.filter((s) => s.score >= floor).map((s) => s.t);
}

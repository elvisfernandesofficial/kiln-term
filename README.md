# Kiln

[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/elvisfernandesofficial/kiln-term/badge)](https://scorecard.dev/viewer/?uri=github.com/elvisfernandesofficial/kiln-term) [![CodeQL](https://github.com/elvisfernandesofficial/kiln-term/actions/workflows/codeql.yml/badge.svg)](https://github.com/elvisfernandesofficial/kiln-term/actions/workflows/codeql.yml)

> Installed as **Kiln Terminal**, so searching "terminal" finds it.

A workspace-first desktop terminal built with Tauri, xterm.js and a Rust pty backend.

![Kiln demo: split panes, saved workspaces, the icon sidebar and themes](docs/demo.gif)

Status: early beta (Windows tested most; macOS and Linux need testers). Roadmap and task board: see the [open issues](https://github.com/elvisfernandesofficial/kiln-term/issues) and [milestones](https://github.com/elvisfernandesofficial/kiln-term/milestones).

## Install

### Package managers

| System | Command | Status |
| --- | --- | --- |
| Windows (winget) | `winget install ElvisFernandes.KilnTerminal` | pending review (not live yet) |
| Windows (Scoop) | `scoop bucket add kiln https://github.com/elvisfernandesofficial/scoop-kiln` then `scoop install kiln-terminal` | available |
| macOS (Homebrew) | `brew install --cask elvisfernandesofficial/kiln/kiln-terminal` | new, not yet tested on a Mac |

winget is waiting for Microsoft's review ([submission](https://github.com/microsoft/winget-pkgs/pull/507643)); until it is accepted, use Scoop or the installers below. Maintainers: see [packaging/README.md](packaging/README.md).

### Download an installer

Download the installer for your system from the [Releases page](https://github.com/elvisfernandesofficial/kiln-term/releases): `.msi`/`.exe` (Windows), `.dmg` (macOS), `.AppImage`/`.deb` (Linux).

> **Unsigned beta: security warnings are expected.**
> Kiln's installers are not code-signed yet. Your OS may warn you the first time you download or open them. This is normal for a new, unsigned app (the warnings are based on reputation and signatures, not on a scan of the app). Code signing is planned (see issue #21).
>
> **Windows**
> - Edge/Chrome may say the file "isn't commonly downloaded": open the download menu, choose **Keep**, then **Keep anyway**.
> - SmartScreen may say "Windows protected your PC": click **More info**, then **Run anyway**.
>
> **macOS**
> - If it says Kiln Terminal "cannot be opened because the developer cannot be verified": right-click the app, choose **Open**, then **Open** again. Or go to System Settings, Privacy & Security, and click **Open Anyway**.
> - Fallback in Terminal: `xattr -dr com.apple.quarantine "/Applications/Kiln Terminal.app"`
>
> **Linux**
> - AppImage: `chmod +x Kiln*Terminal*.AppImage`, then run it.
> - .deb: `sudo apt install ./Kiln*Terminal*.deb` (or `sudo dpkg -i`).
> - There is normally no signature warning on Linux.

## Verify your download

Every release includes a file called `SHA256SUMS` that lists the SHA-256 checksum of each installer. Checking it proves the file you downloaded is exactly the file we built (not damaged or swapped on the way). **This does not remove the SmartScreen / Gatekeeper warnings**: those come from missing code signing (see issue #21), not from checksums.

Download `SHA256SUMS` into the same folder as the installer, then:

**Windows (PowerShell)**: compare the output with the matching line in `SHA256SUMS`:
```powershell
Get-FileHash "Kiln Terminal_0.1.1_x64_en-US.msi" -Algorithm SHA256
```
(Command Prompt: `certutil -hashfile "Kiln Terminal_0.1.1_x64_en-US.msi" SHA256`)

**macOS**: `shasum -a 256 -c SHA256SUMS --ignore-missing`

**Linux**: `sha256sum -c SHA256SUMS --ignore-missing`

You should see `OK` next to your file. Replace the example file name with the one you downloaded. If a release also has `SHA256SUMS.minisig`, you can check that the checksum file itself is ours with [Minisign](https://jedisct1.github.io/minisign/): `minisign -Vm SHA256SUMS -P <public key>` (the public key is published in `docs/minisign.pub` once signing is switched on).

## Updates

From the first version with this feature onward, Kiln checks GitHub for new releases and shows a small banner: **Update and restart**, **Later** or **Release notes**. It never restarts on its own and asks before closing your terminals. Turn the check off in Settings ("Check for updates automatically"), or check by hand with **Check for updates…** in the command palette. Older versions without this feature need one manual install.

## Using Kiln

- **Workspaces** group related terminals. Create one with `Mod+Shift+N`, switch with `Mod+Shift+]` / `Mod+Shift+[`. They are saved automatically.
- **Closing and deleting workspaces**: the **×** on a workspace closes it. Nothing is lost: it moves to **Saved workspaces** in the sidebar (or the 🗂 button when the sidebar is collapsed) and you can reopen it any time. If programs are still running in it, Kiln lists them and asks first. To remove a workspace for good, use the trash icon on a saved workspace (or right-click > Delete permanently…); Kiln asks you to confirm and it cannot be undone.
- **Tabs** live inside a workspace. New tab `Mod+Shift+T`, close `Mod+Shift+W`, next/previous `Ctrl+Tab` / `Ctrl+Shift+Tab`. Re-order by dragging a tab, or move the current tab with `Mod+Shift+PageUp` / `Mod+Shift+PageDown` (also in the tab right-click menu and the command palette). Each new tab opens in the directory you last visited, and tabs reopen there after a restart.
- **Split panes** inside a tab: split right `Mod+Shift+D`, split down `Mod+Shift+E`, close pane `Mod+Shift+X`, move focus with `Mod+Alt+Arrow`. Drag the dividers to resize. Each pane has its own shell and remembers its own directory; new panes open in the focused pane's directory.
- **Shells**: each terminal (every pane too) remembers its own shell. Use the **▾** next to **+**, right-click a tab or **+**, or the command palette ("New terminal with: …") to pick one; pick the default for plain new tabs in Settings. A split pane starts the same shell as the pane it splits. Kiln finds PowerShell 7, Windows PowerShell, Command Prompt, Git Bash and WSL distros on Windows, and bash/zsh/fish/pwsh (from `$SHELL`, `/etc/shells` and `PATH`) elsewhere. If a saved shell is gone, the terminal starts the default shell and says so.
- **Startup commands**: right-click a tab or pane and choose "Set startup command…" to type one or more lines into that terminal as soon as its shell is ready (for example `cd ~/app` then `npm run dev`). Terminals with one show a ⚡ marker. They run when a terminal is started (new tab, split, restart), not when Kiln reopens your last session, unless you turn on "Run startup commands when Kiln restores terminals" in Settings.
- **Export and import**: right-click a workspace and choose "Export workspace…" (or use the command palette to export one or all) to save a `.json` file with its tabs, split layout, names, colours, icons, shells, startup commands and folders. "Import workspace…" shows a preview first and adds nothing until you confirm. Name clashes can keep both or replace the old one; folders or shells that don't exist on this computer fall back to your home folder and default shell. The file format is versioned (`format: "kiln-workspaces"`, `version: 1`). Check what's in a file before you share it: it contains your folder paths and any startup commands.
- **SSH profiles**: open the command palette and choose "SSH profiles…" (or Settings > SSH profiles > Manage) to save a server with its host, user, port, optional key file (pick it with Browse…) and optional jump host. Open one from the ▾ next to the + button, or from the palette ("SSH: name", "Split pane right with SSH: name"). Kiln runs the `ssh` program on your computer (on Windows that is the built-in OpenSSH Client), so your `~/.ssh/config`, agent and known hosts all work, and the Host can be a name from that file. **Kiln never stores passwords or key passphrases**: if the server asks, you type it in the terminal. A profile only remembers where your key file is, never its contents. SSH panes reconnect when you reopen Kiln or press Reconnect. They are not included in workspace exports (the pane exports as a plain terminal).
- **Imported startup commands never run by themselves.** Importing only reads the file. Commands in it stay blocked (⚠ in the sidebar and tab, and a banner) until you review them and choose Allow, either in the import preview or later from the workspace menu.
- **Snippets**: save commands you use often (palette: "Manage snippets…"). `Mod+Shift+S` opens a picker: Enter types the snippet at your prompt so you can edit it, `Mod+Enter` types it and runs it. Snippets can be exported to and imported from a `.json` file (`format: "kiln-snippets"`); importing never runs anything.
- **Running processes** (`Mod+Shift+M`, cogwheel menu or palette: "Running processes"): total CPU, memory and disk space, then the programs Kiln started (each terminal's shell and what it launched, grouped by workspace, tab and pane) and, below, every other process on the computer with search and sorting. You can stop a program Kiln started, after a confirmation; other programs are read-only. It refreshes every 2 seconds while open, reads everything locally and sends nothing anywhere.
- **Command palette** (`Mod+K`) finds any action, workspace or tab.
- **Find in scrollback** `Mod+Shift+F`, **command history search** `Mod+Shift+H`.
- **Settings** `Mod+,` for themes, font size and rebinding keys. Font size `Mod+=` / `Mod+-`, collapse the sidebar to icons `Mod+Shift+B` (hide it entirely `Mod+Alt+B`).

`Mod` means `Cmd` on macOS and `Ctrl` on Windows and Linux.

Directory tracking uses a small hook per shell: bash, zsh, fish and PowerShell report the directory at every prompt, Git Bash and WSL (bash/zsh/fish inside the distro) do too, and Command Prompt reports it through its prompt string. A custom `PROMPT` in cmd is kept, but changing it inside the session (`prompt ...`) switches tracking off for that terminal. Other shells (sh, dash, nushell…) work but reopen in the home directory. WSL terminals reopen at their Linux path; a Windows path (for example from a PowerShell tab) is translated to `/mnt/c/...`, and the other way round.

If you installed Kiln from a released installer you don't need anything in the next section.

## Build locally

You only need this to run Kiln from source or to work on it.

### Prerequisites

All platforms:

- **Node.js** 20.19+ or 22.12+ (<https://nodejs.org>)
- **Rust** (stable), installed with [rustup](https://rustup.rs)

Then per platform:

- **Windows**: install the [Visual Studio Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) and tick the **"Desktop development with C++"** workload (about 1.5 GB). WebView2 is already included in Windows 11; on Windows 10 install the [WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
- **macOS**: install the Xcode Command Line Tools: `xcode-select --install`.
- **Linux** (Debian/Ubuntu example):
  ```sh
  sudo apt update
  sudo apt install libwebkit2gtk-4.1-dev build-essential curl wget file \
    libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
  ```
  Other distributions: see the [Tauri prerequisites](https://tauri.app/start/prerequisites/).

### Run it

```sh
git clone https://github.com/elvisfernandesofficial/kiln-term.git
cd kiln-term
npm install
npm run tauri dev
```

The first run compiles all the Rust dependencies and takes several minutes. Later runs are fast.

### Build installers

```sh
npm run tauri build
```

Installers and bundles are written to `src-tauri/target/release/bundle/`.

### Other commands

```sh
npm run build   # typecheck + build the frontend
npm test        # unit tests
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Release steps are in [RELEASING.md](RELEASING.md).

## License

MIT

## Security

See [SECURITY.md](SECURITY.md) to report a vulnerability privately, and the [security self-audit](docs/SECURITY-AUDIT.md) for what was checked (a self-audit, not a third-party certification).

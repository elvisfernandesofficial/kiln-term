# Kiln

> Installed as **Kiln Terminal**, so searching "terminal" finds it.

A workspace-first desktop terminal built with Tauri, xterm.js and a Rust pty backend.

Status: early development (pre-beta). Roadmap and task board: see the [open issues](https://github.com/elvisfernandesofficial/kiln-term/issues) and [milestones](https://github.com/elvisfernandesofficial/kiln-term/milestones).

## Install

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

## Using Kiln

- **Workspaces** group related terminals. Create one with `Mod+Shift+N`, switch with `Mod+Shift+]` / `Mod+Shift+[`. They are saved automatically.
- **Tabs** live inside a workspace. New tab `Mod+Shift+T`, close `Mod+Shift+W`, next/previous `Ctrl+Tab` / `Ctrl+Shift+Tab`. Each new tab opens in the directory you last visited, and tabs reopen there after a restart.
- **Split panes** inside a tab: split right `Mod+Shift+D`, split down `Mod+Shift+E`, close pane `Mod+Shift+X`, move focus with `Mod+Alt+Arrow`. Drag the dividers to resize. Each pane has its own shell and remembers its own directory; new panes open in the focused pane's directory.
- **Command palette** (`Mod+K`) finds any action, workspace or tab.
- **Find in scrollback** `Mod+Shift+F`, **command history search** `Mod+Shift+H`.
- **Settings** `Mod+,` for themes, font size and rebinding keys. Font size `Mod+=` / `Mod+-`, toggle sidebar `Mod+Shift+B`.

`Mod` means `Cmd` on macOS and `Ctrl` on Windows and Linux.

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

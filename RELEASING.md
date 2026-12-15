# Releasing Kiln

Pushing a tag that starts with `v` builds installers for Windows, Linux, macOS (Apple Silicon and Intel) and attaches them to a **draft, pre-release** GitHub release. Nothing is public until you publish the draft.

## First beta (`v0.1.0-beta`)

1. Make sure `main` is green and up to date:
   ```sh
   git checkout main
   git pull
   ```
2. Create and push the tag:
   ```sh
   git tag v0.1.0-beta
   git push origin v0.1.0-beta
   ```
3. Open the repo's **Actions** tab and watch the `release` run. All four jobs (Linux, Windows, macOS arm64, macOS Intel) take roughly 10 to 20 minutes. If one fails, open it, read the log, and fix on `main`; then delete the tag (`git push origin :refs/tags/v0.1.0-beta` and `git tag -d v0.1.0-beta`) and tag again.
4. When the run is green, open **Releases**. You will see a **Draft** named "Kiln v0.1.0-beta" with the installers attached (`.msi` and `.exe` for Windows, `.dmg` for macOS, `.AppImage` and `.deb` for Linux).
5. **Test before you publish.** Download the Windows installer and the build for your own machine, install, and try: open a workspace, add tabs, `cd` somewhere, quit, relaunch and check the tab reopens in that directory. Windows and PowerShell are the least tested parts.
6. Edit the draft: write short release notes, keep "Set as a pre-release" ticked, then click **Publish release**.

## Heads-up for users (unsigned builds)

Builds are not code-signed yet, so the first launch shows a warning:

- **Windows**: SmartScreen says "Windows protected your PC". Click *More info* then *Run anyway*.
- **macOS**: Gatekeeper blocks the app. Right-click the app, choose *Open*, then *Open* again (or allow it in System Settings, Privacy & Security).
- **Linux**: `chmod +x Kiln_*.AppImage`, then run it, or install the `.deb`.

Put this in your release notes. Signing later needs an Apple Developer account (macOS) and a code-signing certificate (Windows); the secrets can be added to the workflow where marked.

## Later releases

Bump `version` in `package.json`, `src-tauri/Cargo.toml` and `src-tauri/tauri.conf.json`, merge to `main`, then tag (for example `v0.1.1`) and push the tag. Windows MSI installers need a plain `x.y.z` version, so only the tag carries the `-beta` suffix.

## Making the repo public

At first beta: Settings, General, Danger Zone, *Change visibility*, then Public. Before that, check that no secrets are committed (none are at the moment) and that the LICENSE (MIT) is what you want.

## Housekeeping

Turn on *Automatically delete head branches* in Settings, General, so merged PR branches are removed for you.

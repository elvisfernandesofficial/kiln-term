# Releasing Kiln

Pushing a tag that starts with `v` builds installers for Windows, Linux, macOS (Apple Silicon and Intel) and attaches them to a **draft, pre-release** GitHub release. Nothing is public until you publish the draft.

## How versions work

The version lives in five places (`package.json`, `package-lock.json`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`). You never edit them by hand: [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) reads the commit messages since the last tag (see "Commit messages" in CONTRIBUTING.md), picks the next version, updates all five files, writes `CHANGELOG.md`, makes a `chore(release)` commit and creates the tag `vX.Y.Z`.

| Command | What it does |
| --- | --- |
| `npm run release:dry` | Shows what would happen. Changes nothing. Use it first. |
| `npm run release:first` | The very first release: keeps the version at `0.1.0` and tags `v0.1.0`. |
| `npm run release` | Next version from commits: `fix:` gives patch, `feat:` gives minor (breaking changes give major, or minor while below 1.0). |
| `npm run release:pre` | A numbered prerelease such as `0.2.0-0`, then `0.2.0-1`. |
| `npm run release -- --release-as 0.2.0` | Force an exact version. |

**Why no `-beta` in the version?** The Windows MSI installer only accepts numeric prerelease parts (`0.2.0-1` works, `0.2.0-beta.1` breaks the build). So the first beta is simply `v0.1.0`. It is still published as a draft, pre-release GitHub release (see `release.yml`), which is what marks it as beta for users.

## Releasing (every time, including the first beta)

Run these in a terminal in the repo (Windows PowerShell is fine; run the lines one at a time rather than with `&&`):

```sh
git checkout main
git pull
npm install
npm run release:dry      # look at the output; first time use release:first below
npm run release:first    # first release only. Later releases: npm run release
git push --follow-tags origin main
```

`--follow-tags` pushes the release commit and the `v...` tag together, and the tag starts the `release` workflow. If `main` is branch-protected and the push is refused, do this instead: put the release commit through a PR (run the release on a branch, open and merge the PR), then on `main` after merging create the tag by hand: `git tag v0.1.0` and `git push origin v0.1.0`.

Then:

1. Open the repo's **Actions** tab and watch the `release` run. All four jobs (Linux, Windows, macOS arm64, macOS Intel) take roughly 10 to 20 minutes. If one fails, read the log and fix on `main`; then delete the tag (`git push origin :refs/tags/v0.1.0` and `git tag -d v0.1.0`), reset the release commit if needed, and release again.
2. When the run is green, open **Releases**. You will see a **Draft** named "Kiln Terminal v0.1.0" with the installers attached (`.msi` and `.exe` for Windows, `.dmg` for macOS, `.AppImage` and `.deb` for Linux).
3. **Test before you publish.** Download the Windows installer and the build for your own machine, install, and try: open a workspace, add tabs, `cd` somewhere, quit, relaunch and check the tab reopens in that directory. Windows and PowerShell are the least tested parts.
4. Check the draft also has `SHA256SUMS` (made by the `checksums` job, which runs after all four builds; `SHA256SUMS.minisig` appears too once signing is set up below). Quick check on your machine: download `SHA256SUMS` and the installer, then `Get-FileHash` / `sha256sum -c` as in the README's "Verify your download".
5. Edit the draft (if you want this release to reach people through in-app updates, see "In-app updates" below): paste the relevant part of `CHANGELOG.md` **below** the existing "Unsigned beta: security warnings are expected" note (it is added automatically by `release.yml`; double check it is still there and still accurate, and remove it only once installers are signed). Keep "Set as a pre-release" ticked for a release that should not update anyone yet (updates only follow releases published as latest), then click **Publish release**.

## In-app updates (automatic updates inside Kiln)

Kiln can check GitHub for a newer version and offer "Update and restart" in a small banner. It asks before restarting, because that stops programs running in terminals (workspaces, tabs and folders come back on their own). Users can turn the automatic check off in Settings ("Check for updates automatically"), and "Check for updates…" is in the command palette.

This uses a **separate, free update-signing key**, not OS code signing (SmartScreen/Gatekeeper warnings are unaffected, see issue #21). The app only installs updates signed by your key, so nobody else can push a fake update. Until you finish the one-time setup below, releases still work; they just do not offer updates, and the app quietly skips update checks.

### One-time setup (about 10 minutes)

1. **Make the key pair** on your computer. In PowerShell, in the repo folder:
   ```sh
   npx tauri signer generate -w $HOME\.tauri\kiln.key
   ```
   (macOS/Linux: `-w ~/.tauri/kiln.key`.) It asks for a password; choose one and save it in your password manager. It creates two files: `kiln.key` (the **private** key) and `kiln.key.pub` (the **public** key).
2. **Back up `kiln.key` and the password** somewhere safe (password manager, encrypted backup). **If you lose either one, nobody who already installed Kiln can ever update again; they would have to download a new installer by hand.** Never commit `kiln.key` or paste it anywhere public.
3. **Put the public key in the app.** Done: the public key is committed in `src-tauri/tauri.conf.json` (`plugins.updater.pubkey`). Only the first release built *after* that commit can self-update; earlier installs must be reinstalled by hand once.
4. **Add two GitHub secrets**: repo Settings, Secrets and variables, Actions, New repository secret.
   - `TAURI_SIGNING_PRIVATE_KEY`: the **full contents** of `kiln.key` (PowerShell: `Get-Content $HOME\.tauri\kiln.key -Raw | Set-Clipboard`, then paste).
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`: the password from step 1.
5. Release as usual. The `release` run now also builds the signed update files and attaches `latest.json` and `.sig` files to the draft. The run log says "Updater key found" (or warns that the key is missing).

### Every release that should update users

- Publish the draft **without** "Set as a pre-release" ticked, and leave "Set as the latest release" ticked. The app looks at `releases/latest/download/latest.json`, and GitHub's "latest" never includes pre-releases or drafts, so a pre-release will not reach anyone's app. (The unsigned-warning text in the release body can stay.)
- The repo must be **public** so the app can read the release without logging in.
- Check the published release has `latest.json`, and `.sig` files next to the installers (for example `Kiln.Terminal_0.1.4_x64-setup.exe.sig`).

### Limits to know

- Updates only reach people who already have a version **with** this feature. v0.1.2 and older have no updater, so those users install the first updating version by hand once. After that they update from inside Kiln.
- The first updating release only updates users **from that version onward**.
- On Windows the installer closes Kiln, installs, and reopens it. On macOS the app is replaced and relaunched. On Linux only the AppImage updates itself; `.deb` users reinstall by hand.

### Checking it works end to end

1. Finish the one-time setup, then release (for example) v0.1.3 and publish it as latest (not pre-release). Install v0.1.3 on your machine.
2. Make a small visible change, run `npm run release`, push the tag, wait for the run, and publish v0.1.4 as latest.
3. Open the installed v0.1.3. Within about 10 seconds (or via the palette, "Check for updates…") the banner "Kiln Terminal 0.1.4 is available" should appear. Click **Update and restart**, watch the progress, then **Restart now** and confirm. Kiln reopens as 0.1.4 with your tabs and folders restored.
4. Also try: **Later** (banner goes away until the next launch), **Release notes**, and turning the Settings checkbox off (no banner after a restart). If something fails, the debug log ("Show debug log location" in the palette) has a line starting `update check failed`.

## Checksums and signatures

The `checksums` job in `release.yml` lists every installer's SHA-256 in `SHA256SUMS` and uploads it to the draft release. It needs nothing from you. Users verify with the steps in the README ("Verify your download"; the same text is in the release body). This only proves the file is intact and is what we built. It does **not** remove SmartScreen or Gatekeeper warnings; only code signing does (issue #21).

**Optional Minisign signature (later).** A signature proves `SHA256SUMS` itself came from you. To turn it on:
1. Install Minisign and run `minisign -G -W -p docs/minisign.pub -s minisign.key` (`-W` means no password, which CI needs).
2. Commit `docs/minisign.pub` (the public half, safe to share). **Never commit `minisign.key`.**
3. Repo Settings, Secrets and variables, Actions, New repository secret, name `MINISIGN_KEY`, value = the full text of `minisign.key`. Then delete the local key file or keep it in a password manager.
Until the secret exists the signing step is skipped; releases still get `SHA256SUMS`.

**Testing the checksums job without a tag.** Tags are pushed by you, so test with a manual run: Actions, `release`, *Run workflow*, pick `main`. It builds from the branch name as the tag and creates a **draft** release called "Kiln Terminal main"; check it has `SHA256SUMS`, then delete that draft (and nothing public is touched). Or just release v0.1.2 normally and check the draft before publishing.

## Heads-up for users (unsigned builds)

Builds are not code-signed yet, so users see warnings. The wording lives in [docs/unsigned-warning.md](docs/unsigned-warning.md) and is used in the README (Install), in the release body set by `release.yml`, and must stay on every release page. When you change one, change all three. Signing plan: issue #21.

## Making the repo public

At first beta: Settings, General, Danger Zone, *Change visibility*, then Public. Before that, check that no secrets are committed (none are at the moment) and that the LICENSE (MIT) is what you want.

## After you publish (package managers)

Once a release is **published** (not draft), the package-manager files need the new version and hashes. Details and first-time setup: [packaging/README.md](packaging/README.md).

1. In the repo folder: `git pull`, then `node packaging/update.mjs` (reads the new `SHA256SUMS`). Commit the changed files under `packaging/` through a PR (or ask me to).
2. **winget** (PR #507643 is awaiting review; until it is accepted there is nothing to update; after that): `wingetcreate update ElvisFernandes.KilnTerminal --version X.Y.Z --urls <link to the -setup.exe> --submit`, or let the winget-releaser Action do it after it is set up.
3. **Scoop** (live; the bucket does not update itself, so do this every release): open <https://github.com/elvisfernandesofficial/scoop-kiln>, click `bucket`, click `kiln-terminal.json`, click the pencil (Edit), select all and paste the new `packaging/scoop/kiln-terminal.json`, click **Commit changes**. Users then run `scoop update kiln-terminal`.
4. **Homebrew** (live, every release): open <https://github.com/elvisfernandesofficial/homebrew-kiln>, click `Casks`, click `kiln-terminal.rb`, click the pencil, select all and paste the new `packaging/homebrew/Casks/kiln-terminal.rb`, click **Commit changes**. Users then run `brew upgrade --cask kiln-terminal`.
5. When winget is accepted, change its status in `README.md` and `site/index.html` to available. Once someone has tested Homebrew on a Mac, drop the "not yet tested" note.

Flathub (#44) is not done yet; it needs a separate manifest.

## Housekeeping

Turn on *Automatically delete head branches* in Settings, General, so merged PR branches are removed for you.

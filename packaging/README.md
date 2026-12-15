# Package manager files

Files for installing Kiln Terminal with `winget` (Windows), Scoop (Windows) and Homebrew (macOS). Nothing here is published automatically. Each manager has its own place to publish; the steps are below.

Regenerate everything for a release (needs Node 18+, no installs):

```sh
node packaging/update.mjs          # latest published release
node packaging/update.mjs v0.1.4   # a specific tag
```

It reads the real SHA-256 values from the release's `SHA256SUMS`, so run it only after the release is **published** (not draft).

| Manager | Source in this repo | Where it is published | Status |
| --- | --- | --- | --- |
| winget | `packaging/winget/manifests/...` | PR to [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs) | submitted: [PR #507643](https://github.com/microsoft/winget-pkgs/pull/507643), awaiting review |
| Scoop | `packaging/scoop/kiln-terminal.json` | your own repo `scoop-kiln` | live, verified on Windows |
| Homebrew | `packaging/homebrew/Casks/kiln-terminal.rb` | your own repo `homebrew-kiln` | live, not yet tested on a Mac |

## Honest notes about unsigned installers

- **winget**: the Microsoft validation pipeline installs the app in a VM and scans it. An unsigned installer is allowed, but it can be flagged by SmartScreen or antivirus checks and a reviewer may ask questions or reject it. If that happens, reply on the PR; the real fix is code signing (issue #21). The installer used is the NSIS `-setup.exe` (per-user, silent switch `/S`), so no admin rights are needed.
- **Scoop**: no review, you control the bucket. Users still get the SmartScreen warning when the app first starts.
- **Homebrew**: in your own tap there is no review. The cask prints a `caveats` note with the `xattr` command because macOS will block the unsigned, un-notarized app. (The official `homebrew/cask` repo will not accept it until it is signed and notarized, so stay with the tap.)
- None of these files were run on a real Windows or macOS machine by the author. The first install on each system is the real test (see "Test it" under each section).

## winget: first submission (manual, once)

Package id: `ElvisFernandes.KilnTerminal`. Install command once accepted: `winget install ElvisFernandes.KilnTerminal` (or `winget install kiln`, the moniker).

On your Windows PC, in PowerShell, in the repo folder:

1. Check the manifests locally: `winget validate --manifest packaging\winget\manifests\e\ElvisFernandes\KilnTerminal\0.1.6`
2. Test-install them (needs a one-time `winget settings --enable LocalManifestFiles`, run as administrator): `winget install --manifest packaging\winget\manifests\e\ElvisFernandes\KilnTerminal\0.1.6`. Check Kiln opens, then remove it with `winget uninstall ElvisFernandes.KilnTerminal`.
3. Fork [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs): open it, click **Fork**, then **Create fork**.
4. In your fork, click **Add file**, **Upload files**, and drag in the folder `manifests` from `packaging\winget` (it must end up as `manifests/e/ElvisFernandes/KilnTerminal/0.1.6/` with the three `.yaml` files). Click **Commit changes**, choose **Create a new branch**, **Propose changes**, then **Create pull request**.
5. Title the PR `New package: ElvisFernandes.KilnTerminal version 0.1.6`. Tick the checklist boxes in the PR template honestly.
6. A bot runs validation (a few hours). Fix anything it reports by pushing to the same branch. A Microsoft moderator then merges it.

Alternative that does steps 3 to 5 for you: install [wingetcreate](https://github.com/microsoft/winget-create) (`winget install wingetcreate`) and run `wingetcreate submit <manifest folder> --token <PAT>`.

Later releases: run `node packaging/update.mjs`, then `wingetcreate update ElvisFernandes.KilnTerminal --version X.Y.Z --urls <url of the -setup.exe> --submit`, or repeat steps 3 to 5 with the new folder.

**Automation (only after the first PR is accepted):** the [winget-releaser](https://github.com/vedantmgoyal9/winget-releaser) GitHub Action opens that PR after each release. It needs a classic personal access token with `public_repo` scope saved as repo secret `WINGET_TOKEN`, and your fork of winget-pkgs. Not wired yet on purpose.

## Scoop: publish the bucket

A bucket is just a GitHub repo with the manifest in it.

1. Go to <https://github.com/new>. Repository name: `scoop-kiln`. Public. Tick **Add a README file**. Click **Create repository**.
2. In the new repo click **Add file**, **Create new file**. Name it `bucket/kiln-terminal.json` (typing the `/` makes the folder). Paste the contents of `packaging/scoop/kiln-terminal.json`. Click **Commit changes**.
3. Test it in PowerShell: 
   ```
   scoop bucket add kiln https://github.com/elvisfernandesofficial/scoop-kiln
   scoop install kiln/kiln-terminal
   ```
   Check Kiln starts (Start menu shortcut "Kiln Terminal"), then `scoop uninstall kiln-terminal`.

The manifest has `checkver` and `autoupdate`, but a bucket does NOT update itself unless you add the Scoop `excavator` GitHub Action. Until then, after each release you paste the new file into `scoop-kiln` by hand (see RELEASING.md, "After you publish"). Users who already installed get the new version with `scoop update kiln-terminal` once the bucket is updated. If the NSIS install via Scoop misbehaves (for example the uninstall step), tell me and I will switch the manifest to the MSI.

## Homebrew: publish the tap

1. Go to <https://github.com/new>. Repository name: `homebrew-kiln` (the `homebrew-` prefix is required). Public. Tick **Add a README file**. Click **Create repository**.
2. In the new repo click **Add file**, **Create new file**. Name it `Casks/kiln-terminal.rb`. Paste the contents of `packaging/homebrew/Casks/kiln-terminal.rb`. Click **Commit changes**.
3. Test on a Mac:
   ```
   brew tap elvisfernandesofficial/kiln
   brew install --cask kiln-terminal
   ```
   Then open the app (see the caveat text brew prints if macOS blocks it) and `brew uninstall --cask kiln-terminal`.

Users install with `brew install --cask elvisfernandesofficial/kiln/kiln-terminal`.

## After every release

See "After you publish" in `RELEASING.md`.

#!/usr/bin/env node
// Regenerates the winget, Scoop and Homebrew files for a release.
// Usage: node packaging/update.mjs [vX.Y.Z]   (default: latest published release)
// Needs Node 18+ and internet. It downloads only SHA256SUMS, never the installers.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'elvisfernandesofficial/kiln-term';
const ID = 'ElvisFernandes.KilnTerminal';
const root = dirname(fileURLToPath(import.meta.url));

let tag = process.argv[2];
if (!tag) {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { 'User-Agent': 'kiln-packaging' } });
  if (!r.ok) throw new Error(`Cannot read latest release: HTTP ${r.status}`);
  tag = (await r.json()).tag_name;
}
if (!/^v\d+\.\d+\.\d+$/.test(tag)) throw new Error(`Unexpected tag "${tag}" (expected vX.Y.Z)`);
const v = tag.slice(1);
const base = `https://github.com/${REPO}/releases/download/${tag}`;

const sums = await fetch(`${base}/SHA256SUMS`);
if (!sums.ok) throw new Error(`No SHA256SUMS on ${tag}: HTTP ${sums.status}`);
const table = {};
for (const line of (await sums.text()).split('\n')) {
  const m = line.trim().match(/^([0-9a-f]{64})\s+\*?(.+)$/i);
  if (m) table[m[2]] = m[1].toLowerCase();
}
const need = (name) => {
  if (!table[name]) throw new Error(`${name} is missing from SHA256SUMS of ${tag}`);
  return table[name];
};

const exeName = `Kiln.Terminal_${v}_x64-setup.exe`;
const exeHash = need(exeName);
const dmgArm = need(`Kiln.Terminal_${v}_aarch64.dmg`);
const dmgIntel = need(`Kiln.Terminal_${v}_x64.dmg`);
const date = new Date().toISOString().slice(0, 10);
const out = (rel, text) => {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, text);
  console.log('wrote packaging/' + rel);
};

// ---- winget (manifest schema 1.6.0) ----
const dir = `winget/manifests/e/ElvisFernandes/KilnTerminal/${v}`;
const hdr = (type) => `# yaml-language-server: $schema=https://aka.ms/winget-manifest.${type}.1.6.0.schema.json\n`;
const tail = (type) => `ManifestType: ${type}\nManifestVersion: 1.6.0\n`;
out(`${dir}/${ID}.yaml`, hdr('version') + `PackageIdentifier: ${ID}\nPackageVersion: ${v}\nDefaultLocale: en-US\n` + tail('version'));
out(`${dir}/${ID}.installer.yaml`, hdr('installer') + `PackageIdentifier: ${ID}
PackageVersion: ${v}
InstallerType: nullsoft
Scope: user
InstallModes:
  - interactive
  - silent
  - silentWithProgress
InstallerSwitches:
  Silent: /S
  SilentWithProgress: /S
UpgradeBehavior: install
ReleaseDate: ${date}
Installers:
  - Architecture: x64
    InstallerUrl: ${base}/${exeName}
    InstallerSha256: ${exeHash.toUpperCase()}
` + tail('installer'));
out(`${dir}/${ID}.locale.en-US.yaml`, hdr('defaultLocale') + `PackageIdentifier: ${ID}
PackageVersion: ${v}
PackageLocale: en-US
Publisher: Elvis Fernandes
PublisherUrl: https://github.com/elvisfernandesofficial
PublisherSupportUrl: https://github.com/${REPO}/issues
PackageName: Kiln Terminal
PackageUrl: https://github.com/${REPO}
License: MIT
LicenseUrl: https://github.com/${REPO}/blob/main/LICENSE
ShortDescription: A workspace-first terminal with saved workspaces, tabs that remember their folder, split panes and a command palette.
Description: Kiln Terminal is an open-source desktop terminal. Save workspaces, keep several tabs per workspace that reopen in their last directory, split panes, switch shells (PowerShell, cmd, WSL, Git Bash), and use a command palette and themes.
Moniker: kiln
Tags:
  - terminal
  - terminal-emulator
  - shell
  - tauri
  - xterm
ReleaseNotesUrl: https://github.com/${REPO}/releases/tag/${tag}
` + tail('defaultLocale'));

// ---- Scoop ----
out('scoop/kiln-terminal.json', JSON.stringify({
  version: v,
  description: 'Workspace-first terminal with saved workspaces, tabs that remember their folder and split panes',
  homepage: `https://github.com/${REPO}`,
  license: 'MIT',
  notes: 'Kiln is not code-signed yet, so Windows SmartScreen may warn the first time you open it.',
  architecture: { '64bit': { url: `${base}/${exeName}`, hash: exeHash } },
  installer: { file: exeName, args: ['/S', '/D=$dir'] },
  uninstaller: { file: 'uninstall.exe', args: ['/S'] },
  shortcuts: [['kiln.exe', 'Kiln Terminal']],
  checkver: 'github',
  autoupdate: {
    architecture: { '64bit': { url: `https://github.com/${REPO}/releases/download/v$version/Kiln.Terminal_\${version}_x64-setup.exe` } },
    hash: { url: `https://github.com/${REPO}/releases/download/v$version/SHA256SUMS` },
  },
}, null, 2) + '\n');

// ---- Homebrew cask ----
out('homebrew/Casks/kiln-terminal.rb', `cask "kiln-terminal" do
  arch arm: "aarch64", intel: "x64"

  version "${v}"
  sha256 arm:   "${dmgArm}",
         intel: "${dmgIntel}"

  url "https://github.com/${REPO}/releases/download/v#{version}/Kiln.Terminal_#{version}_#{arch}.dmg",
      verified: "github.com/${REPO}/"
  name "Kiln Terminal"
  desc "Workspace-first terminal with saved workspaces, tabs and split panes"
  homepage "https://github.com/${REPO}"

  livecheck do
    url :url
    strategy :github_latest
  end

  app "Kiln Terminal.app"

  zap trash: [
    "~/Library/Application Support/dev.kiln.terminal",
    "~/Library/Caches/dev.kiln.terminal",
    "~/Library/Saved Application State/dev.kiln.terminal.savedState",
    "~/Library/WebKit/dev.kiln.terminal",
  ]

  caveats <<~EOS
    Kiln is not code-signed or notarized yet, so macOS may refuse to open it.
    If it says the developer cannot be verified, run:
      xattr -dr com.apple.quarantine "/Applications/Kiln Terminal.app"
    or right-click the app, choose Open, then Open again.
  EOS
end
`);
console.log(`Done for ${tag}.`);

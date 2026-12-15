# Changelog

All notable changes to this project will be documented in this file. See [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version) for commit guidelines.

## [0.1.6](https://github.com/elvisfernandesofficial/kiln-term/compare/v0.1.5...v0.1.6) (2026-12-15)

## [0.1.5](https://github.com/elvisfernandesofficial/kiln-term/compare/v0.1.4...v0.1.5) (2026-12-15)

### Features

* **updater:** add updater public key ([#63](https://github.com/elvisfernandesofficial/kiln-term/issues/63)) ([aaae092](https://github.com/elvisfernandesofficial/kiln-term/commit/aaae0921731689ddcb7558cf8f2e2023880bcc67))
* winget, Scoop and Homebrew packaging ([#62](https://github.com/elvisfernandesofficial/kiln-term/issues/62)) ([7aca699](https://github.com/elvisfernandesofficial/kiln-term/commit/7aca69960f48d860cd30e5abca8fb944556484cc)), references [#44](https://github.com/elvisfernandesofficial/kiln-term/issues/44)

## [0.1.4](https://github.com/elvisfernandesofficial/kiln-term/compare/v0.1.3...v0.1.4) (2026-12-15)

## [0.1.3](https://github.com/elvisfernandesofficial/kiln-term/compare/v0.1.2...v0.1.3) (2026-12-15)

### Features

* in-app auto-update via the Tauri updater (closes [#20](https://github.com/elvisfernandesofficial/kiln-term/issues/20)) ([#59](https://github.com/elvisfernandesofficial/kiln-term/issues/59)) ([c39f392](https://github.com/elvisfernandesofficial/kiln-term/commit/c39f3924040eb81827d983ba8bea6ee98b33e6b5))
* landing page in site/ with GitHub Pages workflow (closes [#43](https://github.com/elvisfernandesofficial/kiln-term/issues/43)) ([#58](https://github.com/elvisfernandesofficial/kiln-term/issues/58)) ([ba9cd68](https://github.com/elvisfernandesofficial/kiln-term/commit/ba9cd68d39f29815cec88eeca49ff2169ad5496e))

### Bug Fixes

* **ci:** split Pages workflow into build and deploy jobs ([#61](https://github.com/elvisfernandesofficial/kiln-term/issues/61)) ([0293d7b](https://github.com/elvisfernandesofficial/kiln-term/commit/0293d7b0b93ceed1dc0152944b05493c561d5252)), closes [#60](https://github.com/elvisfernandesofficial/kiln-term/issues/60)

## [0.1.2](https://github.com/elvisfernandesofficial/kiln-term/compare/v0.1.1...v0.1.2) (2026-12-15)

### Features

* icons for workspaces and tabs (closes [#16](https://github.com/elvisfernandesofficial/kiln-term/issues/16)) ([#56](https://github.com/elvisfernandesofficial/kiln-term/issues/56)) ([4bbabd9](https://github.com/elvisfernandesofficial/kiln-term/commit/4bbabd98056d274e673a2b41dd3414e721ea59f1))
* workspace import/export and per-pane startup commands (closes [#18](https://github.com/elvisfernandesofficial/kiln-term/issues/18), closes [#19](https://github.com/elvisfernandesofficial/kiln-term/issues/19)) ([#57](https://github.com/elvisfernandesofficial/kiln-term/issues/57)) ([b1c3338](https://github.com/elvisfernandesofficial/kiln-term/commit/b1c3338dee7bd8b1fb737d75d464bc76c5ed46a4))

## [0.1.1](https://github.com/elvisfernandesofficial/kiln-term/compare/v0.1.0...v0.1.1) (2026-12-15)

### Features

* choose a shell per terminal (PowerShell, cmd, Git Bash, WSL, zsh/bash/fish) ([#36](https://github.com/elvisfernandesofficial/kiln-term/issues/36)) ([9ab6f79](https://github.com/elvisfernandesofficial/kiln-term/commit/9ab6f79b8b037c1921bacdc7424e34dd7addc76c)), closes [#17](https://github.com/elvisfernandesofficial/kiln-term/issues/17)
* close/split buttons and context menu on split panes ([#38](https://github.com/elvisfernandesofficial/kiln-term/issues/38)) ([b015942](https://github.com/elvisfernandesofficial/kiln-term/commit/b015942e65c04d562dd70478d4149a8cfce3e759)), closes [#37](https://github.com/elvisfernandesofficial/kiln-term/issues/37)
* split panes with draggable dividers, per-pane cwd and persistence ([#33](https://github.com/elvisfernandesofficial/kiln-term/issues/33)) ([b51a2e5](https://github.com/elvisfernandesofficial/kiln-term/commit/b51a2e5e0025b8c13aaeac963d5cd23bf5bcad01))

### Bug Fixes

* blank split panes after relaunch ([#53](https://github.com/elvisfernandesofficial/kiln-term/issues/53)) ([0e26f3f](https://github.com/elvisfernandesofficial/kiln-term/commit/0e26f3faced706aac7a28c2a10e71fd4081167a9)), closes [#52](https://github.com/elvisfernandesofficial/kiln-term/issues/52)
* Git Bash args (--rcfile must precede -i), add spawn arg tests ([#46](https://github.com/elvisfernandesofficial/kiln-term/issues/46)) ([d92a65a](https://github.com/elvisfernandesofficial/kiln-term/commit/d92a65a3571a9b8de919d650bc55ffad9a29ac03)), closes [#45](https://github.com/elvisfernandesofficial/kiln-term/issues/45)
* keep last directory safe, fall back to parent or home, avoid blank panes, add debug log ([#48](https://github.com/elvisfernandesofficial/kiln-term/issues/48)) ([047db01](https://github.com/elvisfernandesofficial/kiln-term/commit/047db012827612ca50a09de218d8691f2645d85a)), closes [#47](https://github.com/elvisfernandesofficial/kiln-term/issues/47)

## 0.1.0 (2026-12-15)

# Contributing to Kiln

Thanks for helping! Kiln is a Tauri + React + xterm.js app with a Rust pty backend.

## Getting started

Follow the "Build locally" section of the [README](README.md), then:

```sh
npm run tauri dev
```

## Before you open a pull request

- Run `npm run build` (typecheck) and `npm test`.
- For Rust changes, run `cargo fmt` and `cargo clippy` in `src-tauri`.
- Keep pull requests small and focused, and describe what changed and how you tested it.
- Note which OS you tested on. Windows, macOS and Linux behave differently, especially around shells.

## Commit messages

Releases are versioned automatically from commit messages, so start each one with a type (this is the [Conventional Commits](https://www.conventionalcommits.org) style):

- `feat: add split panes` (new feature, bumps the minor version)
- `fix: restore cwd on Windows` (bug fix, bumps the patch version)
- `docs:`, `chore:`, `refactor:`, `test:`, `ci:`, `perf:` (no version bump)
- Add `!` after the type or a `BREAKING CHANGE:` line in the body for breaking changes, for example `feat!: change workspace file format`.

PRs are squash-merged, so the PR title is what ends up in the history: give it the same `type: summary` form.

## Reporting bugs and requesting features

Use the issue templates. For bugs, include your OS, Kiln version and the shell you use.

## Roadmap

Planned work lives in [issues](https://github.com/elvisfernandesofficial/kiln-term/issues), grouped by milestone (`v0.1.0-beta`, `v0.2`, `later`). Issues labelled `good first issue` are a good place to start.

## License

By contributing you agree your work is released under the MIT license.

# Kiln security self-audit

**Date:** 2026-12-18 · **Version audited:** 0.1.9 (commit `52079ce` plus the fixes listed below)

> **This is a self-audit, not a third-party certification.** It was done by the project's maintainers with the help of an AI assistant (Claude). No independent security firm has reviewed Kiln. Nothing here is a guarantee that Kiln has no vulnerabilities. Please report anything you find: see [SECURITY.md](../SECURITY.md).

## What Kiln is, from a security view

Kiln is a desktop terminal. By design it runs commands you type, so it can do anything you can do. The security goals are therefore narrower:

1. Nothing should make Kiln run commands or send data **you did not ask for** (for example a workspace file someone sent you).
2. **Secrets** (API tokens, passwords) should not leak into files, exports, logs or screens.
3. **Updates and downloads** should be verifiable.
4. The web view (the UI) should not be able to be turned against the Rust side.

## What was checked

| Area | Result |
| --- | --- |
| Tauri config and permissions | Window has only default core, updater and restart permissions. No shell, file-system or opener plugin is enabled. **Finding #118:** no Content-Security-Policy. Fixed. |
| Rust commands (pty, shells, processes, files, store) | Commands take plain data. Process stop is limited to Kiln's own process tree. File dialogs are opened from Rust; the UI can only read what the user picks (size-limited, text only). Spec files are limited to `.json/.yaml/.yml`. |
| API client (HTTP) | Requests are sent from Rust; only `http(s)` is allowed; body is size-limited (5 MB) and time-limited. **Finding #119:** custom auth headers could follow a cross-host redirect. Fixed: redirects to another scheme, host or port are no longer followed. Requests to local/private addresses are **allowed on purpose** (it is a developer tool for localhost APIs). |
| Secrets | Tokens, passwords and secret variables are stored only in the OS keychain under the name "Kiln Terminal API". Names are validated so the UI cannot read other programs' entries. If the keychain is unavailable the secret is not saved (no plain-file fallback). Shown request cards are built from masked values. Export contains no secrets. |
| SSH profiles | Kiln never stores passwords or key contents, only the path to a key file. `ssh` is started directly (no shell); host, user and jump host must start with a letter or digit, so they cannot be read as ssh options. |
| Import / export | Imported workspace files are parsed and cleaned. **Startup commands in an imported file are blocked until the user allows them**, and control characters are stripped. Files over 2 MB are refused. |
| Updater | Updates are checked against a public key in the app (minisign). The private key is a GitHub secret and was never committed. |
| GitHub Actions | **Finding #120:** CI had no explicit permissions, actions were referenced by movable tags, no Dependabot, unvalidated manual tag input. Fixed. Secrets are passed through environment variables, not pasted into scripts. |
| Dependencies | `npm audit`: 0 vulnerabilities. `cargo audit` (RustSec database): 0 vulnerabilities, 3 "unmaintained" notices for `zbus_names`, `zvariant`, `zvariant_derive`. They come from Tauri's Linux stack; there is no fixed version to move to, so they are monitored, not changed. |

## Added because of the audit

- Strict CSP in the app window.
- Redirect protection in the API client.
- Least-privilege, SHA-pinned GitHub Actions and Dependabot (weekly).
- CodeQL code scanning (JavaScript/TypeScript and Rust) and OpenSSF Scorecard.
- [SECURITY.md](../SECURITY.md) with private reporting.

## Known limits and accepted risks

- **Unsigned installers** on Windows and macOS (SmartScreen / Gatekeeper warnings). Planned: issue #21.
- The UI process can start shells by design. Protection against a malicious page relies on the CSP and on Kiln never rendering untrusted HTML.
- A malicious site you query from the API tab can read what you send it. That is how HTTP works.
- Clipboard and terminal-escape-sequence behaviour of xterm.js is inherited from that library.
- macOS and Linux were tested less than Windows.
- **Not done:** penetration test, fuzzing, reproducible builds, independent code review.

## How to re-run the checks

```
npm audit
cargo install cargo-audit --locked
cargo audit --file src-tauri/Cargo.lock
```

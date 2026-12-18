# Security policy

## Reporting a vulnerability

Please **do not** open a public issue for a security problem.

Report it privately: go to the [Security tab](https://github.com/elvisfernandesofficial/kiln-term/security/advisories/new) of this repository and choose **Report a vulnerability**. Include what you found, the Kiln version, your operating system, and steps to reproduce.

What to expect (Kiln is a small, volunteer-run project, so these are goals, not guarantees):

- A first reply within **7 days**.
- A fix or a clear plan within **30 days** for confirmed problems, sooner for serious ones.
- Credit in the release notes and the advisory if you want it.

## Supported versions

Only the latest release is supported. Kiln updates itself, so please update first and check the problem is still there.

## Scope

In scope: the Kiln app and installers, the update mechanism, the release and packaging workflows in this repository.
Out of scope: problems in programs you run inside Kiln, the operating system, or third-party servers you send API requests to.

## Verifying a download

Each release has a `SHA256SUMS` file. Compare your installer's checksum with it (commands are in the release notes). In-app updates are verified against Kiln's update signing key before they are installed.

Installers are **not yet code-signed** (see issue #21), so Windows and macOS may show a warning.

## More

A self-audit of Kiln's security design, what was checked and what was not, is in [docs/SECURITY-AUDIT.md](docs/SECURITY-AUDIT.md).

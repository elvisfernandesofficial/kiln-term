# Kiln Terminal website

Plain HTML/CSS/JS, no build step, no tracking. Everything in this folder is published as-is by `.github/workflows/pages.yml`.

The hero demo is `img/demo.webm` and `img/demo.mp4` (small loops) with `img/demo.gif` as the fallback, all made from `docs/demo.gif`. Re-encode them if the GIF changes (ffmpeg, see the PR that added them).

Preview locally: `cd site && python3 -m http.server 8080`, then open http://localhost:8080

## Publish (GitHub Pages)
1. Repo Settings, Pages, Source: **GitHub Actions** (one time).
2. Push to `main`. The workflow publishes `site/`. URL: https://elvisfernandesofficial.github.io/kiln-term/

## Custom domain later
Buy a domain, then either add it in Settings, Pages, Custom domain, or create `site/CNAME` containing just the domain (for example `kiln.example.com`). Add the DNS records GitHub lists (CNAME for a subdomain, A records for the apex). Then update the `canonical`, `og:url` and `og:image` URLs in `index.html`.

## Hostinger instead
Upload the contents of `site/` to the domain's `public_html` (File Manager, or `hostinger up site --domain <domain>`). Not set up; GitHub Pages is the default.

## Download buttons
`main.js` asks the GitHub API for the latest release, picks the installer for the visitor's OS and lists all of them. If that fails, buttons link to the Releases page.

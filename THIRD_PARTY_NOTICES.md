# Third-party notices

Kiln Terminal is MIT licensed (see LICENSE). It bundles the following third-party work.

## Lucide icons (`lucide-react`)

The built-in workspace and tab icons come from [Lucide](https://lucide.dev). Only the icons listed in `src/icons.tsx` are included in the app. Every built-in icon is a Lucide icon, used unmodified; none is a brand or trademark logo (Docker, AWS, React and similar are deliberately not included, the generic "Container" and "Cloud" icons stand in). No icons were drawn by hand. The emoji in the picker are characters from the user's system font, not bundled artwork.

```
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

Some Lucide icons (including `terminal`, `server`, `code`, `database`, `lock`, `music`, `monitor`, `activity`, `bell`, `eye`, `camera` and `image`) are derived from Feather and are also under the MIT License, Copyright (c) 2013-present Cole Bemis.

```
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

Emoji in the picker are plain Unicode text drawn by your operating system's emoji font.

## sysinfo

The running-processes window reads CPU, memory, disk and process information with the [sysinfo](https://crates.io/crates/sysinfo) Rust crate (MIT License, Copyright (c) Guillaume Gomez). It runs locally and sends nothing anywhere.

```
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## HTTP client (`reqwest`)

The API tab sends its requests with [reqwest](https://github.com/seanmonstar/reqwest) (MIT or Apache-2.0, at your option), using the operating system's trusted certificates. It was already part of Kiln through the updater; the API tab now uses it directly. Nothing is sent anywhere except the requests you run.

## Keychain access (`keyring`)

Secrets typed into the API tab are stored with [keyring](https://github.com/open-source-cooperative/keyring-rs) (MIT or Apache-2.0, at your option), which uses Windows Credential Manager, the macOS Keychain or the Linux Secret Service. They are never written to Kiln's own files.

## YAML reader (`yaml`)

The API tab reads OpenAPI files written in YAML with [yaml](https://github.com/eemeli/yaml) (ISC licence). It only parses text; it never runs anything.

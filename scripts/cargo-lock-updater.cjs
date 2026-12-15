// Custom updater for commit-and-tag-version: keeps the `kiln` entry in
// src-tauri/Cargo.lock in step with the new version (no cargo needed).
const RE = /(\[\[package\]\]\r?\nname = "kiln"\r?\nversion = ")([^"]+)(")/;

module.exports.readVersion = function (contents) {
  const m = RE.exec(contents);
  if (!m) throw new Error('kiln package not found in Cargo.lock');
  return m[2];
};

module.exports.writeVersion = function (contents, version) {
  return contents.replace(RE, `$1${version}$3`);
};

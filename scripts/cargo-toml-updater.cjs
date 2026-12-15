// Custom updater: bumps `version` in the [package] table of Cargo.toml only
// (dependency lines also contain `version = ...`, so a plain regex is unsafe).
const RE = /(\[package\][^\[]*?\nversion\s*=\s*")([^"]+)(")/;

module.exports.readVersion = function (contents) {
  const m = RE.exec(contents);
  if (!m) throw new Error('[package] version not found in Cargo.toml');
  return m[2];
};

module.exports.writeVersion = function (contents, version) {
  return contents.replace(RE, `$1${version}$3`);
};

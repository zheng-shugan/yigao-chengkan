const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const metadata = require("../manifest.json");
const pkg = require("../package.json");
const lock = require("../package-lock.json");
const versions = require("../versions.json");
const pluginId = "yigao-chengkan";

assert.equal(metadata.id, pluginId, "Registered Obsidian plugin ID cannot change");
assert.match(metadata.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
assert.equal(pkg.name, pluginId);
assert.equal(lock.name, pluginId);
assert.equal(lock.packages[""].name, pluginId);
assert.equal(pkg.version, metadata.version);
assert.equal(lock.version, metadata.version);
assert.equal(lock.packages[""].version, metadata.version);
assert.equal(versions[metadata.version], metadata.minAppVersion);
if (process.env.RELEASE_TAG) assert.equal(process.env.RELEASE_TAG, metadata.version);
if (process.argv[2]) {
  const dir = path.resolve(process.argv[2]);
  for (const name of ["main.js", "manifest.json", "styles.css"]) {
    const contents = fs.readFileSync(path.join(dir, name));
    assert.ok(contents.length, name + " is empty");
    assert.ok(contents.equals(fs.readFileSync(path.join(root, name))), name + " differs from the build");
  }
}
console.log("Verified", pluginId, metadata.version);

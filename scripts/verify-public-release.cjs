const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const { GITHUB_REPOSITORY: repo, RELEASE_TAG: tag, EXPECTED_DIGEST: expected } = process.env;
assert.ok(repo && tag && expected, "Missing release verification parameters");
const files = ["main.js", "manifest.json", "styles.css"];
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

async function check() {
  // Use public URLs so a draft or a token-only download cannot pass.
  const base = "https://github.com/" + repo + "/releases/";
  const page = await fetch(base + "tag/" + tag, {signal: AbortSignal.timeout(20000)});
  assert.ok(page.ok, "Release page: " + page.status);
  const hashes = [];
  for (const name of files) {
    const res = await fetch(base + "download/" + tag + "/" + name, {signal: AbortSignal.timeout(30000)});
    assert.ok(res.ok, name + ": " + res.status);
    const bytes = Buffer.from(await res.arrayBuffer());
    assert.ok(bytes.length > 0, name + " is empty");
    hashes.push(hash(bytes) + "  " + name + "\n");
    if (name === "manifest.json") assert.deepEqual(JSON.parse(bytes.toString()), require("../manifest.json"));
  }
  assert.equal(hash(hashes.join("")), expected, "Public release does not match build");
  console.log(base + "tag/" + tag, "verified", expected);
}

(async () => {
  for (let attempt = 1; ; attempt++) {
    try { await check(); return; }
    catch (err) {
      if (attempt === 5) throw err;
      console.warn(err.message);
      await new Promise(resolve => setTimeout(resolve, 3000 * attempt));
    }
  }
})().catch(err => { console.error(err); process.exitCode = 1; });

"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const mirrorDir = path.join(root, "app", "src", "main", "assets", "academy");
const manifestPath = path.join(mirrorDir, "ACADEMY_BUILD.json");
const appRootHtml = fs.readFileSync(
  path.join(root, "app", "src", "main", "assets", "index.html"),
  "utf8",
);
const docsHtml = fs.readFileSync(path.join(root, "docs", "index.html"), "utf8");
const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");

const requiredAssets = [
  "index.html",
  "app.mjs",
  "content.mjs",
  "runtime.mjs",
  "experiments.mjs",
  "styles.css",
  "lab.html",
  "appendix.html",
  "appendix.mjs",
  "reference.html",
  "reference.mjs",
  "claims-data.mjs",
  "icon-192.png",
  "icon-512.png",
];

function sha256(file) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));

for (const file of requiredAssets) {
  assert.ok(
    fs.existsSync(path.join(mirrorDir, file)),
    `Academy mirror is missing ${file}`,
  );
  assert.ok(
    fs.statSync(path.join(mirrorDir, file)).size > 0,
    `Academy mirror file is empty: ${file}`,
  );
}

assert.ok(manifest && typeof manifest === "object" && !Array.isArray(manifest), "ACADEMY_BUILD.json must be an object");
assert.ok(typeof manifest.sourceCommit === "string" && /^[0-9a-f]{40}$/.test(manifest.sourceCommit), "ACADEMY_BUILD.json needs a 40-hex sourceCommit");
assert.ok(Array.isArray(manifest.files), "ACADEMY_BUILD.json needs a files array");

const listedPaths = [];
for (const entry of manifest.files) {
  assert.ok(entry && typeof entry === "object", "manifest entry must be an object");
  assert.equal(typeof entry.path, "string", "manifest entry needs a path");
  assert.ok(entry.path && !entry.path.startsWith("/") && !entry.path.includes("..") && !/[A-Za-z]:[\\/]/.test(entry.path), `manifest path must be relative and local: ${entry.path}`);
  assert.ok(!/\/data\//.test(entry.path) && !/\/Users\//.test(entry.path) && !/\\/.test(entry.path), `manifest path leaks a local path: ${entry.path}`);
  assert.ok(Number.isInteger(entry.size) && entry.size > 0, `manifest size must be positive: ${entry.path}`);
  assert.match(entry.sha256, /^[0-9a-f]{64}$/, `manifest needs a SHA-256 hash: ${entry.path}`);
  const mirrored = path.join(mirrorDir, entry.path);
  assert.ok(fs.existsSync(mirrored), `manifest file is missing from mirror: ${entry.path}`);
  assert.equal(sha256(mirrored), entry.sha256, `hash mismatch for ${entry.path}`);
  assert.equal(fs.statSync(mirrored).size, entry.size, `size mismatch for ${entry.path}`);
  listedPaths.push(entry.path);
}
for (const file of requiredAssets) {
  assert.ok(listedPaths.includes(file), `ACADEMY_BUILD.json does not list ${file}`);
}

const mirrorTextFiles = [];
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(?:html|mjs|js|css)$/.test(entry.name)) mirrorTextFiles.push(full);
  }
}
walk(mirrorDir);
const rootHtml = fs.readFileSync(path.join(mirrorDir, "index.html"), "utf8");
const link = /<a\b[^>]*\bid=["']academy-lab-link["'][^>]*>([\s\S]*?)<\/a>/i.exec(rootHtml);
assert.ok(link, "academy mirror root must expose #academy-lab-link");
assert.equal(link[1].replace(/<[^>]+>/g, "").trim(), "Khám phá phòng thí nghiệm");
assert.match(rootHtml, /<h1\b[^>]*>[^<]+<\/h1>/i);

for (const file of mirrorTextFiles) {
  const text = fs.readFileSync(file, "utf8");
  const tags = [...text.matchAll(/<(?:script|link|iframe)\b[^>]*>/gi)].map(match => match[0]);
  for (const tag of tags) {
    const url = /\b(?:src|href)=["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
    assert.doesNotMatch(url, /^(?:https?:)?\/\//i, `remote script/stylesheet/iframe reference in ${path.relative(mirrorDir, file)}: ${tag}`);
  }
  assert.doesNotMatch(text, /(?:src|href)=["'](?:file:|\/data\/|\/Users\/|[A-Za-z]:[\\/])/i, `absolute local path in ${path.relative(mirrorDir, file)}`);
}

const claimsData = fs.readFileSync(path.join(mirrorDir, "claims-data.mjs"), "utf8");
assert.match(claimsData, /"id": "C01"/, "Academy mirror claims data must start at C01");
assert.match(claimsData, /"id": "C56"/, "Academy mirror claims data must include C56");
assert.match(
  fs.readFileSync(path.join(mirrorDir, "reference.mjs"), "utf8"),
  /from '\.\/claims-data\.mjs'/,
  "Academy mirror reference page must load local claims data",
);

const labHtml = fs.readFileSync(path.join(mirrorDir, "lab.html"), "utf8");
assert.match(labHtml, /<iframe\b[^>]*\bsrc=["']\.\.\/index\.html["']/i, "lab iframe must use the relative ../index.html path");

assert.match(appRootHtml, /href=["'](?:\.\/)?academy\/index\.html["']/i, "Android root asset must link to academy/index.html");
assert.match(docsHtml, /href=["']https:\/\/song-nguyet\.github\.io\/academy\/["']/i, "docs/index.html must link to the hosted Academy");
assert.doesNotMatch(docsHtml, /href=["'](?:\.\/)?academy\/index\.html["']/i, "docs/index.html must not use an invalid local academy mirror link");

assert.ok(/Neuralese Academy/i.test(readme), "README must mention Neuralese Academy");
assert.match(readme, /offline[\s\S]{0,200}academy|academy[\s\S]{0,200}offline/i, "README must document offline Academy behavior");

const workflow = fs.readFileSync(path.join(root, ".github", "workflows", "build_android_apk.yml"), "utf8");
const mirrorStep = workflow.indexOf("node tests/academy_assets.test.js");
const gradleStep = workflow.indexOf("gradle assembleRelease");
assert.ok(mirrorStep > -1, "CI workflow must run the Academy asset smoke test");
assert.ok(gradleStep > -1 && mirrorStep < gradleStep, "Academy asset smoke test must run before Android Gradle assembly");

const scriptPath = path.join(root, "scripts", "sync_academy_assets.py");
assert.ok(fs.existsSync(scriptPath), "scripts/sync_academy_assets.py must exist");
const script = fs.readFileSync(scriptPath, "utf8");
assert.match(script, /--source/);
assert.match(script, /--destination/);
assert.match(script, /ACADEMY_BUILD\.json/);

console.log(`academy_assets: ${requiredAssets.length}/${requiredAssets.length} mirror files, ${listedPaths.length} manifest entries, lab ../index.html, root/docs/README/CI OK`);

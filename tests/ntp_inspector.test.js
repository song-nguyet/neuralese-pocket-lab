"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const docsHtml = fs.readFileSync(path.join(root, "docs", "index.html"), "utf8");
const appHtml = fs.readFileSync(
  path.join(root, "app", "src", "main", "assets", "index.html"),
  "utf8",
);

global.window = {};
global.document = {
  getElementById: () => ({ textContent: "", value: "" }),
};
require(path.join(root, "docs", "ntp_inspector.js"));

const results = global.window.NeuraleseNtpJs.selfTest();
assert.equal(results.length, 15);
for (const [name, ok] of results) {
  assert.ok(ok, `NTP inspector self-test failed: ${name}`);
}

for (const [label, html] of [
  ["docs/index.html", docsHtml],
  ["app/src/main/assets/index.html", appHtml],
]) {
  assert.match(html, /id="ntpHex"/, `${label}: missing ntpHex`);
  assert.match(html, /id="ntpOut"/, `${label}: missing ntpOut`);
  assert.match(
    html,
    /<script src="ntp_inspector\.js"><\/script>/,
    `${label}: missing inspector script tag`,
  );
  assert.match(
    html,
    /ntpInspectorSelfTest\(\)/,
    `${label}: missing self-test button`,
  );
  assert.match(html, /id="lensSlider"/, `${label}: missing Tuned Lens slider`);
  assert.match(html, /ntpInspectorLoad\(4\)/, `${label}: missing v0.4 X25519 button`);
}

assert.ok(
  fs.existsSync(path.join(root, "app", "src", "main", "assets", "ntp_inspector.js")),
  "Android asset copy of ntp_inspector.js is missing",
);

console.log("ntp_inspector: 15/15 crypto vectors (v0.1-v0.4 + X25519) + Tuned Lens + HTML OK");

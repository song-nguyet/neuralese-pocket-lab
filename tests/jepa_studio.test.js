"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const assetDir = path.join(root, "app", "src", "main", "assets");
const wasmBytes = fs.readFileSync(path.join(assetDir, "jepa_studio.wasm"));
const data = JSON.parse(fs.readFileSync(path.join(assetDir, "jepa_studio_data.json"), "utf8"));
const { instantiate, fmt } = require(path.join(assetDir, "jepa_studio.js"));

(async () => {
  assert.ok(wasmBytes.length > 1000 && wasmBytes.length < 100 * 1024, `wasm asset delta too large: ${wasmBytes.length}`);
  const api = await instantiate(wasmBytes);
  api.seed(17);
  const gs = Math.sin(1), gc = Math.cos(1);
  const goal = [gs, gc, 0, gs * gc, gs * gs, gc * gc, 0, 0, 0, 1];
  assert.ok(api.tdEnergyScratch(goal, goal) === 0, "TD energy at goal must be zero");
  const far = api.tdEnergyScratch([0, 1, 0, 0, 0, 1, 0, 0, 0, 1], goal);
  assert.ok(Number.isFinite(far) && far > 0, `expected positive far energy, got ${far}`);
  assert.ok(Math.abs(api.tdEnergyState(1.0, 0.0, 1.0)) < 1e-6, "goal energy mismatch");
  const aL2 = api.l2CemStep(-2.0, 0.5, 25, 48);
  const aTd = api.tdCemStep(-2.0, 0.5, 1.0, 25, 48);
  assert.ok(Number.isFinite(aL2) && Math.abs(aL2) <= 2.0001);
  assert.ok(Number.isFinite(aTd) && Math.abs(aTd) <= 2.0001);
  assert.equal(api.maskSample(6, 4) > 0, true);
  assert.equal(api.tubeSample(4, 4, 2) > 0, true);

  // Offline telemetry viewer matches the frozen JEPA studio subset within 1e-6.
  assert.ok(Math.abs(data.t32.TDEnsemble_success_mean - 0.92) < 1e-6);
  assert.ok(Math.abs(data.t34.TDEnsemble_success_mean - 0.845) < 1e-6);
  assert.ok(Math.abs(data.t36.sj8_containment_gain_max - 0.04) < 1e-6);
  assert.equal(data.schema_version, undefined);
  assert.equal(data.source_schema_version, "28.0.0");
  assert.equal(fmt(data.t32.TDEnsemble_success_mean), "0.920000");

  const appHtml = fs.readFileSync(path.join(assetDir, "index.html"), "utf8");
  const docsHtml = fs.readFileSync(path.join(root, "docs", "index.html"), "utf8");
  for (const [label, html] of [["app", appHtml], ["docs", docsHtml]]) {
    assert.match(html, /id="jepa-world"/, `${label}: missing JEPA mode card`);
    assert.match(html, /id="jepa-cost"/, `${label}: missing L2/TD toggle`);
    assert.match(html, /id="jepa-run"/, `${label}: missing JEPA run button`);
    assert.match(html, /<script src="jepa_studio\.js"><\/script>/, `${label}: missing local JEPA script`);
    assert.doesNotMatch(html, /cdn\./i, `${label}: external CDN reference`);
  }
  assert.ok(!/[a-z]+:\/\//i.test(fs.readFileSync(path.join(assetDir, "jepa_studio.js"), "utf8")), "JEPA asset must not call external network");
  console.log(`jepa_studio: wasm ${wasmBytes.length}B offline; energy=${far.toFixed(4)} toggle + telemetry OK`);
})().catch(err => { console.error(err); process.exit(1); });

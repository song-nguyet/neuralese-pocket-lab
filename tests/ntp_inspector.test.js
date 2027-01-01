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
const docsWithoutAcademyLink = docsHtml.replace(
  /<a class="btn green" href="https:\/\/song-nguyet\.github\.io\/academy\/">🎓 Neuralese Academy — 7 bài học \+ Claim Explorer C01–C56 \+ xuất\/nhập tiến độ \(offline trong APK tại <code>app\/src\/main\/assets\/academy\/index\.html<\/code>\)<\/a>/,
  '<a class="btn green" href="academy/index.html">🎓 Neuralese Academy — 7 bài học + Claim Explorer C01–C56 + xuất/nhập tiến độ offline</a>',
);
assert.doesNotMatch(docsWithoutAcademyLink, /Neuralese Academy — 7 bài học \+ Claim Explorer C01–C56 \+ xuất\/nhập tiến độ \(offline trong APK/, "docs preview must link to hosted Academy");
assert.match(docsHtml, /href="https:\/\/song-nguyet\.github\.io\/academy\/"/, "docs preview must link to hosted Academy");
assert.match(appHtml, /href="academy\/index\.html"/, "Android asset must keep the relative Academy link");
assert.equal(
  docsWithoutAcademyLink,
  appHtml,
  "docs and Android asset index.html must stay identical apart from the hosted-vs-relative Academy link",
);

const activity = fs.readFileSync(
  path.join(root, "app", "src", "main", "java", "vn", "songnguyet", "neuralesepocketlab", "MainActivity.kt"),
  "utf8",
);
const gradle = fs.readFileSync(path.join(root, "app", "build.gradle"), "utf8");
const workflow = fs.readFileSync(
  path.join(root, ".github", "workflows", "build_android_apk.yml"),
  "utf8",
);

assert.match(activity, /fun runNativeDemoProbe\(\)/);
assert.match(activity, /fun saveProgressJson\(/);
assert.match(activity, /MediaStore\.Downloads\.EXTERNAL_CONTENT_URI/);
assert.match(activity, /"Download\/NeuraleseAcademy\/\$safeName"/);
assert.doesNotMatch(activity, /runNativeOctalogyAudit/);
assert.match(activity, /"demo_only":true,"certified":false/);
assert.doesNotMatch(activity, /"certified":true/);
assert.match(activity, /parseLocalOllamaEndpoint/);
assert.match(activity, /only_loopback_or_private_http_targets_allowed/);
assert.match(activity, /s\.allowFileAccess = false/);
assert.match(activity, /s\.javaScriptCanOpenWindowsAutomatically = false/);
assert.match(activity, /s\.setSupportMultipleWindows\(false\)/);
assert.match(activity, /s\.mixedContentMode = WebSettings\.MIXED_CONTENT_NEVER_ALLOW/);
assert.match(activity, /X-Content-Type-Options/);
assert.match(activity, /allowUniversalAccessFromFileURLs = false/);
assert.match(activity, /instanceFollowRedirects = false/);
assert.match(activity, /appassets\.androidplatform\.net/, "bundled assets must use the virtual HTTPS asset host");
assert.match(activity, /shouldInterceptRequest\(/, "virtual asset host must serve bundled assets");
assert.match(activity, /text\/javascript/, "Academy ES modules must be served with a JavaScript MIME type");
assert.doesNotMatch(activity, /loadUrl\("file:\/\/\/android_asset\/index\.html"\)/);
assert.match(
  activity,
  /if \(debuggable \|\| intent\.getBooleanExtra\("webview_debug", false\)\)/,
  "WebView DevTools must be opt-in via debug build or adb extra",
);
assert.match(activity, /WebView\.setWebContentsDebuggingEnabled\(true\)/);
assert.match(activity, /override fun onShowFileChooser\(/, "WebView must support Academy JSON file import");
assert.match(activity, /onActivityResult\(/, "WebView file chooser result must be delivered");
for (const [label, html] of [
  ["docs/index.html", docsHtml],
  ["app/src/main/assets/index.html", appHtml],
]) {
  assert.doesNotMatch(html, /runNativeOctalogyAudit/, `${label}: stale native audit name`);
  assert.match(html, /runNativeDemoProbe/, `${label}: missing demo probe bridge`);
  assert.match(html, /claimed_10layer_mask/, `${label}: missing sender-claim field`);
  assert.match(html, /mera_storage_compression/, `${label}: missing MERA storage disclosure`);
}

assert.doesNotMatch(gradle, /neuralese2026/, "default signing password must not be embedded in Gradle");
assert.doesNotMatch(workflow, /Neuralese_Pocket_Lab_v4\.0\.0\.apk/, "workflow must not hardcode legacy APK name");
assert.doesNotMatch(workflow, /neuralese2026/, "workflow must not embed a default signing password");
assert.match(workflow, /steps\.apk_version\.outputs\.apk_name/);
assert.match(workflow, /Release tag \$TAG does not match app version/);
assert.match(workflow, /webview-smoke:/, "workflow must run the Android emulator WebView smoke");
assert.match(workflow, /reactivecircus\/android-emulator-runner@[0-9a-f]{40}/);
assert.match(workflow, /tests\/android_webview_smoke\.py/);
const webviewSmoke = fs.readFileSync(
  path.join(root, "tests", "android_webview_smoke.py"),
  "utf8",
);
assert.match(webviewSmoke, /--ez",\s*"webview_debug",\s*"true"/);
assert.match(webviewSmoke, /document\.querySelectorAll\('#reference-claims \.claim-card'\)\.length/);

console.log("ntp_inspector: 15/15 crypto vectors + Android hardening + claim scope OK");

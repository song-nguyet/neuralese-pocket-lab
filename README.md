# NEURALESE POCKET LAB v4.0.3 — Offline Android APK (Universal Cognitive Bus + Split Privacy + NTP/2 + X25519/NTP v0.4 Verifier + 30L Tuned Lens + 5 WASM SIMD128)

> 📖 **[Neuralese Pocket Lab Explained — full scientific explainer (EN/VI) / Giải thích khoa học đầy đủ song ngữ Anh–Việt](https://song-nguyet.github.io/neuralese-pocket-lab-explained.html)**


> **Zenodo DOI:** [`10.5281/zenodo.25467768`](https://doi.org/10.5281/zenodo.25467768) (record version `4.0.0`; archived from the archive-only patch release `v4.0.1`).

> **📋 Evidence status (Baseline 2026):** claim IDs, seeds, artifacts and limits live in the [claims ledger](https://github.com/song-nguyet/song-nguyet.github.io/blob/main/CLAIMS.md); rerun instructions in [REPRO.md](https://github.com/song-nguyet/song-nguyet.github.io/blob/main/REPRO.md). **External independent reproductions: 0** (2026-12-24); one third-party wire-level check of NTP v0.3 (Pactrover, AI agent, 2026-12-17; uses §5 floats/`phase_commit` inputs, not end-to-end or a security audit) is recorded under C22 in the claims ledger; external third-party implementations of NTP v0.4: **0**. Current release `v4.0.3` was built by the `release` event on 2027-01-01 from commit `0ea36d3` (`674,020` bytes, SHA-256 `53692a0bb2d1ee489f9335d1eeff9050c515e521368ce6583b8c4bbe3e0f5ec2`; `versionCode 403`, `versionName 4.0.3`): CI-built and archive-inspected, **not reinstalled on a physical device**. Its APK is signed with the persistent repository release keystore (certificate SHA-256 `9e6bf3a7bfd96a9be88e3dca1571f046ac1aa85bf91bd95ff89f70d981e99d98`); this differs from the legacy v4.0.2 certificate, so Android may require uninstalling the old app before installing v4.0.3. The previous v4.0.2 asset remains available with its legacy filename and checksum `bafa80dc37d6c89cd098d11e1fb83d457cd7d4bab3a06aba8c27ad0ecf4a6f4d`. This repository is a **demo** for **C13**, not a hardened or independently audited app.

<p align="center">
  <a href="https://github.com/song-nguyet/neuralese-pocket-lab/actions"><img src="https://img.shields.io/github/actions/workflow/status/song-nguyet/neuralese-pocket-lab/build_android_apk.yml?branch=main&label=Signed%20Android%20APK%20CI" alt="Android APK CI" /></a>
  <a href="https://github.com/song-nguyet/neuralese-pocket-lab/releases/download/v4.0.3/Neuralese_Pocket_Lab_v4.0.3.apk"><img src="https://img.shields.io/badge/Download%20Signed%20APK-v4.0.3-10b981" alt="Download APK" /></a>
  <a href="https://song-nguyet.github.io/neuralese-pocket-lab/"><img src="https://img.shields.io/badge/Live%20Web%20Preview-GitHub%20Pages-38bdf8" alt="Web Preview" /></a>
</p>

**Neuralese Pocket Lab (`vn.songnguyet.neuralesepocketlab`, `v4.0.3`, Android `versionCode 403`)** packages the complete **13-Repository `@song-nguyet` Universal Holographic Cognitive Bus Ecosystem** into a lightweight, zero-tracking, 100% offline-ready signed Android APK:
- **8-Mode 60 FPS Touch-Rotatable 3D Observatory** (adding **Universal Holographic Cognitive Bus 3-LLM → 4-Node MERA Bulk Core**).
- **5 Embedded Offline LLVM `wasm32` SIMD128 Kernels + On-Device Split Neuralese Privacy & Offline NTP Frame Verifier/Inspector** (`v0.1` header / `v0.2` HMAC-SHA-256-128 / `v0.3` ChaCha20-Poly1305 / `v0.4` offline X25519 + directional AEAD + epoch ratchet; pure JS with **15 built-in test vectors**, no WebCrypto needed).
- **Real C20 Tuned Lens 30-Layer slider** (`t05b_multislot_tuned_lens_report.json`, KL 18.19 → 2.01 bits; external reproductions: 0).
- **Neuralese Academy (offline)** — the bundled [`academy/index.html`](app/src/main/assets/academy/index.html) path teaches vector states, latent relay, NTP wire frames, SSPJ limits, and evidence cards across five bilingual lessons. It works offline from the APK assets with no network call, never depends on WebGL/WebGPU/WASM or the Android bridge for lesson completion, and its optional embedded lab (`academy/lab.html → ../index.html`) loads the Pocket Lab root page locally. The web preview at [`docs/index.html`](docs/index.html) also links to the online Academy.

## Security & Evidence Boundaries
- The Kotlin `runNativeDemoProbe()` bridge is a deterministic **UI demo probe** (`demo_only: true`, `certified: false`), not a reproducible cryptographic audit; use the Rust SDK/CLI for verification.
- Release builds require `RELEASE_KEYSTORE_BASE64` and `RELEASE_KEYSTORE_PASS`; no default signing password is compiled into Gradle. Future workflow runs name the APK from `app/build.gradle` (`Neuralese_Pocket_Lab_v<versionName>.apk`) and refuse release-tag/version mismatches.
- The published `v4.0.2` asset keeps its historical filename `Neuralese_Pocket_Lab_v4.0.0.apk`; `v4.0.3` uses the version-derived filename `Neuralese_Pocket_Lab_v4.0.3.apk`.
- Cleartext HTTP is enabled only for local/offline Ollama and LAN proxy use. The native Ollama bridge rejects non-`http` schemes, credentials, redirects, and any target outside loopback/private IPv4 or local IPv6 addresses; WebView navigation is restricted to bundled `file:///android_asset/` content.

## Download & Install on Android
Download **[`Neuralese_Pocket_Lab_v4.0.0.apk`](https://github.com/song-nguyet/neuralese-pocket-lab/releases/download/v4.0.3/Neuralese_Pocket_Lab_v4.0.3.apk)** (asset filename kept from the first release; current signed `v4.0.2` build) from [Release `v4.0.2`](https://github.com/song-nguyet/neuralese-pocket-lab/releases/tag/v4.0.2).

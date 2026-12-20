// Neuralese Pocket Lab — offline NTP frame inspector (v0.1 header / v0.2 HMAC-SHA-256-128 / v0.3 ChaCha20-Poly1305)
// Pure JavaScript (no WebCrypto: file:///android_asset is not a secure context). Reference keys are PUBLIC test keys.
(function () {
  "use strict";
  const K256 = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  const enc = (s) => new TextEncoder().encode(s);
  const hex = (b) => Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  const unhex = (h) => {
    h = h.replace(/[^0-9a-fA-F]/g, "");
    if (h.length % 2) throw new Error("odd-length hex");
    const o = new Uint8Array(h.length / 2);
    for (let i = 0; i < o.length; i++) o[i] = parseInt(h.substr(i * 2, 2), 16);
    return o;
  };
  const cat = (...a) => { const n = a.reduce((s, x) => s + x.length, 0); const o = new Uint8Array(n); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
  const ror = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;
  const rotl = (v, c) => ((v << c) | (v >>> (32 - c))) >>> 0;
  const ctEq = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i]; return d === 0; };

  function sha256(msg) {
    const l = msg.length, padded = ((l + 9 + 63) >> 6) << 6;
    const m = new Uint8Array(padded); m.set(msg); m[l] = 0x80;
    const dv = new DataView(m.buffer);
    dv.setUint32(padded - 4, (l * 8) >>> 0); dv.setUint32(padded - 8, Math.floor((l * 8) / 4294967296));
    let h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    const w = new Uint32Array(64);
    for (let o = 0; o < padded; o += 64) {
      for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
      for (let i = 16; i < 64; i++) {
        const s0 = ror(w[i - 15], 7) ^ ror(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        const s1 = ror(w[i - 2], 17) ^ ror(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, hh] = h;
      for (let i = 0; i < 64; i++) {
        const t1 = (hh + (ror(e, 6) ^ ror(e, 11) ^ ror(e, 25)) + ((e & f) ^ (~e & g)) + K256[i] + w[i]) >>> 0;
        const t2 = ((ror(a, 2) ^ ror(a, 13) ^ ror(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
        hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h = [h[0] + a, h[1] + b, h[2] + c, h[3] + d, h[4] + e, h[5] + f, h[6] + g, h[7] + hh].map((v) => v >>> 0);
    }
    const out = new Uint8Array(32), od = new DataView(out.buffer);
    h.forEach((v, i) => od.setUint32(i * 4, v));
    return out;
  }
  function hmacSha256(key, msg) {
    let k = key.length > 64 ? sha256(key) : key;
    const kb = new Uint8Array(64); kb.set(k);
    const ip = kb.map((x) => x ^ 0x36), op = kb.map((x) => x ^ 0x5c);
    return sha256(cat(op, sha256(cat(ip, msg))));
  }
  const hkdfExtract = (salt, ikm) => hmacSha256(salt.length ? salt : new Uint8Array(32), ikm);
  function hkdfExpand(prk, info, len) {
    let okm = new Uint8Array(0), prev = new Uint8Array(0);
    for (let c = 1; okm.length < len; c++) { prev = hmacSha256(prk, cat(prev, info, new Uint8Array([c]))); okm = cat(okm, prev); }
    return okm.slice(0, len);
  }
  function chachaBlock(key, counter, nonce) {
    const s = new Uint32Array(16);
    s[0] = 0x61707865; s[1] = 0x3320646e; s[2] = 0x79622d32; s[3] = 0x6b206574;
    const kd = new DataView(key.buffer, key.byteOffset, 32), nd = new DataView(nonce.buffer, nonce.byteOffset, 12);
    for (let i = 0; i < 8; i++) s[4 + i] = kd.getUint32(i * 4, true);
    s[12] = counter >>> 0;
    for (let i = 0; i < 3; i++) s[13 + i] = nd.getUint32(i * 4, true);
    const x = new Uint32Array(s);
    const qr = (a, b, c, d) => {
      x[a] += x[b]; x[d] = rotl(x[d] ^ x[a], 16); x[c] += x[d]; x[b] = rotl(x[b] ^ x[c], 12);
      x[a] += x[b]; x[d] = rotl(x[d] ^ x[a], 8); x[c] += x[d]; x[b] = rotl(x[b] ^ x[c], 7);
    };
    for (let i = 0; i < 10; i++) {
      qr(0, 4, 8, 12); qr(1, 5, 9, 13); qr(2, 6, 10, 14); qr(3, 7, 11, 15);
      qr(0, 5, 10, 15); qr(1, 6, 11, 12); qr(2, 7, 8, 13); qr(3, 4, 9, 14);
    }
    const out = new Uint8Array(64), od = new DataView(out.buffer);
    for (let i = 0; i < 16; i++) od.setUint32(i * 4, (x[i] + s[i]) >>> 0, true);
    return out;
  }
  function chachaXor(key, counter, nonce, data) {
    const out = new Uint8Array(data.length);
    for (let o = 0; o < data.length; o += 64) {
      const ks = chachaBlock(key, counter + o / 64, nonce);
      for (let i = 0; i < 64 && o + i < data.length; i++) out[o + i] = data[o + i] ^ ks[i];
    }
    return out;
  }
  const leBig = (b) => { let r = 0n; for (let i = b.length - 1; i >= 0; i--) r = (r << 8n) | BigInt(b[i]); return r; };
  function poly1305(otk, msg) {
    const r = leBig(otk.slice(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn, s = leBig(otk.slice(16, 32));
    const p = (1n << 130n) - 5n;
    let acc = 0n;
    for (let i = 0; i < msg.length; i += 16) {
      const ch = msg.slice(i, i + 16);
      acc = ((acc + leBig(ch) + (1n << BigInt(8 * ch.length))) * r) % p;
    }
    acc = (acc + s) & ((1n << 128n) - 1n);
    const out = new Uint8Array(16);
    for (let i = 0; i < 16; i++) { out[i] = Number(acc & 0xffn); acc >>= 8n; }
    return out;
  }
  const pad16 = (b) => cat(b, new Uint8Array((16 - (b.length % 16)) % 16));
  const le64 = (n) => { const o = new Uint8Array(8); new DataView(o.buffer).setBigUint64(0, BigInt(n), true); return o; };
  const aeadTag = (key, nonce, aad, ct) => poly1305(chachaBlock(key, 0, nonce).slice(0, 32), cat(pad16(aad), pad16(ct), le64(aad.length), le64(ct.length)));
  function aeadOpen(key, nonce, aad, ct, tag) {
    if (!ctEq(aeadTag(key, nonce, aad, ct), tag)) throw new Error("ChaCha20-Poly1305 tag authentication failed");
    return chachaXor(key, 1, nonce, ct);
  }

  const MAGIC = "NTP2";
  const BASIS_DESC = enc("neuralese-mera16x-givens0.42-haar4-sspj32-v1");
  const KEY_V02 = enc("Neuralese-NTPv0.2-RefKey-202612!");
  const IKM_V03 = enc("Neuralese-NTPv0.3-AEADKey-202612");
  const VEC_V02 = "4e545032031f0100400004000100000000000000b60c95c8695b2746d20009fbaebfe70eff033e37d90200008135983fd95dbbbe193cfe3bccccf93a28f7ab91ce3ef6b910c089c7558de2ac";
  const VEC_V03 = "4e545032041f0100400004000100000000000000b60c95c8695b2746e08bdbdb8aa15434ff033e37d902000051d34aae74101de7740e2ab8f62e52356fc3bf54cf1026f694cf410e8ee313a0";
  const basisId = () => new DataView(sha256(BASIS_DESC).buffer).getBigUint64(0, true);

  class ReplayWindow {
    constructor() { this.hi = 0n; this.bm = 0n; this.init = false; }
    check(seq) {
      if (seq === 0n) throw new Error("seq_nonce=0 invalid");
      if (!this.init || seq > this.hi) return;
      const d = this.hi - seq;
      if (d >= 64n) throw new Error(`seq_nonce ${seq} outside 64-packet window`);
      if ((this.bm >> d) & 1n) throw new Error(`replay detected for seq_nonce=${seq}`);
    }
    accept(seq) {
      const M = (1n << 64n) - 1n;
      if (!this.init) { this.init = true; this.hi = seq; this.bm = 1n; return; }
      if (seq > this.hi) { const s = seq - this.hi; this.bm = s >= 64n ? 1n : ((this.bm << s) | 1n) & M; this.hi = seq; }
      else this.bm |= 1n << (this.hi - seq);
    }
  }
  const windows = { 3: new ReplayWindow(), 4: new ReplayWindow() };

  function decodeFrame(h, useWindow) {
    const b = unhex(h);
    if (b.length < 4 || String.fromCharCode(...b.slice(0, 4)) !== MAGIC) throw new Error("bad magic (expected 'NTP2')");
    const v = b[4], dv = new DataView(b.buffer);
    if (v === 0x02) {
      if (b.length !== 52) throw new Error("v0.1 frame must be 52 bytes");
      return { version: "v0.1 (0x02)", bytes: 52, note: "64-bit keyed MAC (project-specific) — verify via proxy /v2/ntp2-verify-unpack", payload: [0, 1, 2, 3].map((i) => dv.getFloat32(28 + 4 * i, true)) };
    }
    if (v !== 0x03 && v !== 0x04) throw new Error(`unsupported wire version 0x${v.toString(16)}`);
    if (b.length !== 76) throw new Error(`frame length ${b.length} != 76`);
    const flags = b[5];
    if (flags & 0xe0) throw new Error("reserved flag bits set");
    if (!(flags & 0x04)) throw new Error("missing FLAG_MERA_16X");
    const kid = dv.getUint16(6, true), seq = dv.getBigUint64(12, true), basis = dv.getBigUint64(20, true), witness = dv.getBigUint64(36, true);
    if (kid !== 1) throw new Error(`unknown kid=${kid} (reference key is kid=1)`);
    if (dv.getUint16(8, true) !== 64 || dv.getUint16(10, true) !== 4) throw new Error("dimension mismatch");
    if (seq === 0n) throw new Error("seq_nonce=0 invalid");
    if (basis !== basisId()) throw new Error(`basis_id mismatch 0x${basis.toString(16)}`);
    let payload, scheme;
    if (v === 0x03) {
      if (!ctEq(hmacSha256(KEY_V02, b.slice(0, 60)).slice(0, 16), b.slice(60, 76))) throw new Error("HMAC-SHA-256-128 authentication failed");
      payload = b.slice(44, 60); scheme = "HMAC-SHA-256-128 (payload cleartext on wire)";
    } else {
      const salt = cat(new Uint8Array([kid & 255, kid >> 8]), le64(basis));
      const prk = hkdfExtract(salt, IKM_V03);
      const key = hkdfExpand(prk, enc("NTPv0.3-ChaCha20Poly1305-Key"), 32);
      const iv = hkdfExpand(prk, enc("NTPv0.3-ChaCha20Poly1305-IV12"), 12);
      const nonce = iv.slice(); const sb = le64(seq);
      for (let i = 0; i < 8; i++) nonce[4 + i] ^= sb[i];
      payload = aeadOpen(key, nonce, b.slice(0, 44), b.slice(44, 60), b.slice(60, 76));
      scheme = "ChaCha20-Poly1305 AEAD + HKDF-SHA-256 (payload decrypted)";
    }
    if (useWindow) windows[v].check(seq);
    if (witness & 0xffff00000000fc00n) throw new Error("reserved witness bits set");
    const pdv = new DataView(payload.buffer, payload.byteOffset, 16);
    const floats = [0, 1, 2, 3].map((i) => pdv.getFloat32(4 * i, true));
    if (!floats.every(Number.isFinite)) throw new Error("non-finite payload float");
    if (useWindow) windows[v].accept(seq);
    return { version: v === 0x03 ? "v0.2 (0x03)" : "v0.3 (0x04)", bytes: 76, scheme, kid, seq_nonce: seq.toString(), basis_id: "0x" + basis.toString(16).padStart(16, "0"), wire_payload_hex: hex(b.slice(44, 60)), payload: floats };
  }

  function selfTest() {
    const res = [];
    const t = (name, fn) => { try { res.push([name, !!fn()]); } catch (e) { res.push([name, false]); } };
    t("RFC 4231 #2 HMAC-SHA-256", () => hex(hmacSha256(enc("Jefe"), enc("what do ya want for nothing?"))) === "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");
    t("RFC 5869 A.1 HKDF-SHA-256", () => hex(hkdfExpand(hkdfExtract(unhex("000102030405060708090a0b0c"), new Uint8Array(22).fill(11)), unhex("f0f1f2f3f4f5f6f7f8f9"), 42)) === "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865");
    t("RFC 8439 §2.5.2 Poly1305", () => hex(poly1305(unhex("85d6be7857556d337f4452fe42d506a80103808afb0db2fd4abff6af4149f51b"), enc("Cryptographic Forum Research Group"))) === "a8061dc1305136c6c22b8baf0c0127a9");
    t("RFC 8439 §2.8.2 AEAD tag", () => {
      const key = new Uint8Array(32).map((_, i) => 0x80 + i), nonce = unhex("070000004041424344454647"), aad = unhex("50515253c0c1c2c3c4c5c6c7");
      const pt = enc("Ladies and Gentlemen of the class of '99: If I could offer you only one tip for the future, sunscreen would be it.");
      const ct = chachaXor(key, 1, nonce, pt);
      return hex(ct).startsWith("d31a8d34648e60db7b86afbc53ef7ec2") && hex(aeadTag(key, nonce, aad, ct)) === "1ae10b594f09e26a7e902ecbd0600691";
    });
    t("NTP v0.2 spec vector verifies", () => decodeFrame(VEC_V02, false).seq_nonce === "1");
    t("NTP v0.3 spec vector decrypts", () => decodeFrame(VEC_V03, false).seq_nonce === "1");
    t("v0.3 decrypted floats == v0.2 cleartext floats", () => JSON.stringify(decodeFrame(VEC_V03, false).payload) === JSON.stringify(decodeFrame(VEC_V02, false).payload));
    t("v0.3 1-bit ciphertext tamper rejected", () => { const b = unhex(VEC_V03); b[50] ^= 1; try { decodeFrame(hex(b), false); return false; } catch (e) { return /tag/.test(e.message); } });
    t("v0.2 1-bit tamper rejected", () => { const b = unhex(VEC_V02); b[45] ^= 1; try { decodeFrame(hex(b), false); return false; } catch (e) { return /HMAC/.test(e.message); } });
    return res;
  }

  const out = () => document.getElementById("ntpOut");
  const show = (obj) => { out().textContent = typeof obj === "string" ? obj : JSON.stringify(obj, null, 2); };
  window.ntpInspectorDecode = function () {
    try { show(decodeFrame(document.getElementById("ntpHex").value.trim(), true)); }
    catch (e) { show("❌ REJECTED: " + e.message); }
  };
  window.ntpInspectorSelfTest = function () {
    const r = selfTest();
    show(r.map(([n, ok]) => `${ok ? "PASS" : "FAIL"}  ${n}`).join("\n") + `\n\n${r.filter((x) => x[1]).length}/${r.length} passed (pure JS, offline).`);
  };
  window.ntpInspectorLoad = function (which) {
    document.getElementById("ntpHex").value = which === 2 ? VEC_V02 : VEC_V03;
    show(`Loaded NTP-v0.${which === 2 ? 2 : 3}.md seq=1 test vector. Press "Verify / decrypt".`);
  };
  window.ntpInspectorViaProxy = async function () {
    const base = (document.getElementById("lanProxyUrl").value || "http://127.0.0.1:17890").replace(/\/+$/, "");
    const thought = Array.from({ length: 64 }, (_, i) => Math.cos(0.17 * i + Date.now() % 997 / 997));
    try {
      const r = await fetch(base + "/v2/ntp03-pack", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ thought }) });
      const j = await r.json();
      if (!j.frame_hex) throw new Error(JSON.stringify(j));
      document.getElementById("ntpHex").value = j.frame_hex;
      show({ step: "Rust proxy sealed a v0.3 frame; decrypted here by independent JS code", proxy: base, ...decodeFrame(j.frame_hex, true) });
    } catch (e) {
      show(`Could not use ${base}/v2/ntp03-pack (${e.message}).\nStart: neuralese-cli serve-proxy 0.0.0.0:17890  (neuralese-sdk ≥ v4.1.0)`);
    }
  };
  window.NeuraleseNtpJs = { sha256, hmacSha256, hkdfExtract, hkdfExpand, chachaBlock, poly1305, decodeFrame, selfTest, VEC_V02, VEC_V03 };
})();

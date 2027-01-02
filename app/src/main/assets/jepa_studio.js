"use strict";
(function (global) {
  function instantiate(bytes) {
    return WebAssembly.instantiate(bytes).then(({ instance }) => {
      const e = instance.exports;
      const api = {
        exports: e,
        seed(s) { e.seed(BigInt(s)); },
        l2CemStep(th, om, horizon, samples) {
          return e.cem_step(th, om, horizon, samples);
        },
        tdCemStep(th, om, goalTheta, horizon, samples) {
          return e.td_cem_step(th, om, goalTheta, horizon, samples);
        },
        tdEnergyState(th, om, goalTheta) {
          return e.td_energy_state(th, om, goalTheta);
        },
        tdEnergyScratch(z, goal) {
          const ptr = e.td_input_ptr();
          const f = new Float32Array(e.memory.buffer, ptr, 20);
          for (let i = 0; i < 10; i++) { f[i] = z[i] || 0; f[10 + i] = goal[i] || 0; }
          return e.td_energy_scratch();
        },
        maskSample(grid, blocks) { return e.mask_sample(grid, blocks); },
        tubeSample(grid, frames, tubes) { return e.tube_sample(grid, frames, tubes); },
        memBase() { return e.mem_base(); }
      };
      return api;
    });
  }

  function fmt(v) { return Number(v).toFixed(6); }

  function renderTelemetry(el, data) {
    if (!el) return;
    const rows = [
      ["SJ-6 T32 TDEnsemble", data.t32.TDEnsemble_success_mean, "gate=" + data.t32.sj6_gate_pass],
      ["SJ-7 T34 TD OOD", data.t34.TDEnsemble_success_mean, "AR=" + data.t34.AR_success_mean + " gate=" + data.t34.sj7_gate_pass],
      ["SJ-8 CFG gain", data.t36.sj8_containment_gain_max, "gate=" + data.t36.sj8_gate_pass]
    ];
    el.innerHTML = "<table><tr><th>mode</th><th>metric</th><th>status</th></tr>" + rows.map(r =>
      `<tr><td>${r[0]}</td><td>${fmt(r[1])}</td><td>${r[2]}</td></tr>`).join("") + "</table>";
  }

  async function bootBrowser() {
    try {
      const [bytes, data] = await Promise.all([
        fetch("jepa_studio.wasm").then(r => r.arrayBuffer()),
        fetch("jepa_studio_data.json").then(r => r.json())
      ]);
      const api = await instantiate(bytes);
      api.seed(17);
      const dataEl = document.getElementById("jepa-telemetry");
      renderTelemetry(dataEl, data);
      const out = document.getElementById("jepa-out");
      const canvas = document.getElementById("jepa-canvas");
      const run = () => {
        const mode = (document.getElementById("jepa-cost") || {}).value || "l2";
        const H = 25, th0 = -2.0, om0 = 0.5, goal = 1.0;
        const a = mode === "td" ? api.tdCemStep(th0, om0, goal, H, 48) : api.l2CemStep(th0, om0, H, 48);
        let th = th0, om = om0; const pts = [[th, om]];
        for (let t = 0; t < H; t++) { om += (a - 0.5 * Math.sin(th)) * 0.1; th += om * 0.1; pts.push([th, om]); }
        if (out) out.textContent = `mode=${mode} action=${a.toFixed(6)} td(goal)=${api.tdEnergyState(goal, 0, goal).toFixed(6)} td(far)=${api.tdEnergyState(th, om, goal).toFixed(6)}`;
        if (canvas && canvas.getContext) {
          const ctx = canvas.getContext("2d"), w = canvas.width, h = canvas.height;
          ctx.fillStyle = "#060a14"; ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = "#34d399"; ctx.lineWidth = 2; ctx.beginPath();
          pts.forEach((p, i) => { const X = w/2 + Math.sin(p[0]) * Math.min(w,h) * 0.38; const Y = h/2 - Math.cos(p[0]) * Math.min(w,h) * 0.38; if (i === 0) ctx.moveTo(X,Y); else ctx.lineTo(X,Y); });
          ctx.stroke();
        }
      };
      const btn = document.getElementById("jepa-run"); if (btn) btn.onclick = run;
      renderTelemetry(dataEl, data);
    } catch (_) {
      const out = document.getElementById("jepa-out"); if (out) out.textContent = "JEPA WASM offline";
    }
  }

  global.JepaPocket = { instantiate, renderTelemetry, fmt };
  if (typeof module !== "undefined" && module.exports) module.exports = global.JepaPocket;
  if (typeof window !== "undefined" && typeof document !== "undefined" && typeof fetch === "function") {
    bootBrowser();
  }
})(typeof window !== "undefined" ? window : globalThis);

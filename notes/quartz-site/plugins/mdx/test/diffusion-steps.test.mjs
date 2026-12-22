// Checks the diffusion figure against diffusion2d.py, the NumPy harness that
// trained its weights: the schedules, the timestep subsequences, the network's
// noise predictions, and whole DDIM and DDPM trajectories from the same start
// and the same noise. The forward process is also checked against simulating
// the Markov chain step by step, which the closed form is meant to replace.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../../../content/ml/deep-learning/diffusion-2d");
const json = (name) => JSON.parse(readFileSync(path.join(dir, name), "utf8"));
const fixtures = json("fixtures.json");
const m = await load("components/diffusion-steps/model.ts");
const r = await load("components/diffusion-steps/component.ts");

const close = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${msg}: ${a} vs ${b}`);
const flat = (rows) => Float64Array.from(rows.flat());

test("noise schedules match the harness", () => {
  const lin = m.linearAlphaBars();
  for (const [t, v] of Object.entries(fixtures.alpha_bars_linear)) close(lin[Number(t)], v, 1e-12, `linear index ${t}`);
  const cos = m.cosineAlphaBars();
  for (const [t, v] of Object.entries(fixtures.alpha_bars_cosine)) close(cos[Number(t) - 1], v, 1e-12, `cosine t=${t}`);
  // DDPM's linear schedule leaves about 4e-5 of the signal variance at t = T.
  assert.ok(lin[999] > 3e-5 && lin[999] < 5e-5, `alpha-bar_T = ${lin[999]}`);
});

test("timestep subsequences match numpy.linspace with Python rounding", () => {
  for (const [k, ts] of Object.entries(fixtures.timesteps)) assert.deepEqual(m.timesteps(Number(k)), ts, `k = ${k}`);
});

test("float16 decoding", () => {
  // 1.0, -2.0, 0.5, 65504 (largest half), 2^-24 (smallest subnormal), 0
  const bytes = Uint8Array.from([0x00, 0x3c, 0x00, 0xc0, 0x00, 0x38, 0xff, 0x7b, 0x01, 0x00, 0x00, 0x00]);
  const got = m.decodeHalf(Buffer.from(bytes).toString("base64"));
  assert.deepEqual(Array.from(got), [1, -2, 0.5, 65504, 2 ** -24, 0]);
});

for (const name of ["moons", "eight", "spiral"]) {
  const net = m.loadNet(json(`weights-${name}.json`));
  const fx = fixtures.datasets[name];

  test(`${name}: network predictions match NumPy`, () => {
    for (let i = 0; i < fx.t.length; i++) {
      const eps = m.predictNoise(net, Float64Array.from(fx.x[i]), fx.t[i]);
      close(eps[0], fx.eps[i][0], 1e-9, `eps x, case ${i}`);
      close(eps[1], fx.eps[i][1], 1e-9, `eps y, case ${i}`);
    }
  });

  test(`${name}: 10-step DDIM and DDPM trajectories match NumPy`, () => {
    const ab = m.linearAlphaBars();
    const ddim = m.sampler(net, flat(fx.start), 10, 0, ab, () => assert.fail("DDIM draws no noise"));
    while (ddim.step());
    fx.ddim10.forEach((state, i) => flat(state).forEach((v, j) => close(ddim.trajectory.states[i][j], v, 1e-9, `DDIM state ${i}`)));
    fx.ddim10_x0.forEach((pred, i) => flat(pred).forEach((v, j) => close(ddim.trajectory.x0[i][j], v, 1e-9, `DDIM x0 ${i}`)));
    const ddpm = m.sampler(net, flat(fx.start), 10, 1, ab, (step) => flat(fx.noises[step]));
    while (ddpm.step());
    fx.ddpm10.forEach((state, i) => flat(state).forEach((v, j) => close(ddpm.trajectory.states[i][j], v, 1e-9, `DDPM state ${i}`)));
  });
}

test("the closed form matches simulating the forward chain", () => {
  // x_t = sqrt(1 - beta_t) x_{t-1} + sqrt(beta_t) z, step by step, for a fixed x0.
  const lin = m.linearAlphaBars();
  const x0 = 1.7;
  const n = 20000;
  const z = m.gaussians(n * 1000, 99);
  const checks = { 50: [0, 0], 300: [0, 0], 1000: [0, 0] };
  for (let s = 0; s < n; s++) {
    let x = x0;
    for (let t = 1; t <= 1000; t++) {
      const beta = 1e-4 + ((0.02 - 1e-4) * (t - 1)) / 999;
      x = Math.sqrt(1 - beta) * x + Math.sqrt(beta) * z[s * 1000 + t - 1];
      if (checks[t]) {
        checks[t][0] += x;
        checks[t][1] += x * x;
      }
    }
  }
  for (const [t, [sum, sq]] of Object.entries(checks)) {
    const mean = sum / n;
    const variance = sq / n - mean * mean;
    const ab = lin[Number(t) - 1];
    assert.ok(Math.abs(mean - Math.sqrt(ab) * x0) < 0.03, `mean at t=${t}: ${mean} vs ${Math.sqrt(ab) * x0}`);
    assert.ok(Math.abs(variance - (1 - ab)) < 0.03, `variance at t=${t}: ${variance} vs ${1 - ab}`);
  }
});

const rd = await load("components/diffusion-steps/render.ts");
const count = (html, re) => (html.match(re) ?? []).length;
const dotsIn = (d) => count(d, /h0/g);

test("forward figure: static, two schedules by six timesteps, each panel the closed form", () => {
  const html = r.render({ mode: "forward", data: "moons" });
  assert.match(html, /<figure class="dfst dfs-fwd" data-mode="forward">/);
  assert.doesNotMatch(html, /<(button|input)/, "no controls");
  const panels = [...html.matchAll(/<div class="dfs-panel"><svg[^>]*>.*?<path class="dfs-dots dfs-pt" d="([^"]+)"/g)].map((x) => x[1]);
  assert.equal(panels.length, 12);
  const points = json("points-moons.json").points.slice(0, rd.N_FORWARD);
  const eps = m.gaussians(2 * points.length, 1);
  const schedules = [m.linearAlphaBars(), m.cosineAlphaBars()];
  panels.forEach((d, i) => {
    assert.equal(dotsIn(d), rd.N_FORWARD);
    const ab = schedules[Math.floor(i / 6)];
    const t = rd.FORWARD_TS[i % 6];
    // Recompute x_t = sqrt(ab) x0 + sqrt(1 - ab) eps for the first point and compare with the drawn dot.
    const a = t === 0 ? 1 : ab[t - 1];
    const x = Math.sqrt(a) * points[0][0] + Math.sqrt(1 - a) * eps[0];
    const y = Math.sqrt(a) * points[0][1] + Math.sqrt(1 - a) * eps[1];
    const [, px, py] = d.match(/^M(-?[\d.]+) (-?[\d.]+)h0/);
    const clamp = (v) => Math.max(-2, Math.min(102, v));
    assert.ok(Math.abs(Number(px) - clamp(((x + rd.LIM) / (2 * rd.LIM)) * 100)) <= 0.51, `panel ${i} x`);
    assert.ok(Math.abs(Number(py) - clamp(((rd.LIM - y) / (2 * rd.LIM)) * 100)) <= 0.51, `panel ${i} y`);
  });
  assert.match(html, /t = 300<br>ᾱ = 0\.396/);
  assert.match(html, /t = 300<br>ᾱ = 0\.787/);
  assert.equal(count(html, /<path class="dfs-curve/g), 2);
});

test("reverse figure: a cell per sampler and step count, finished at build up to 100 steps", () => {
  const props = { mode: "reverse", data: "eight", sampler: "ddim", steps: 3, src: "/w.json" };
  const html = r.render(props);
  assert.match(html, /<figure class="dfst dfs-rev"[^>]*data-open="ddim-3"/);
  const cells = [...html.matchAll(/<button type="button" class="dfs-cell" name="run" value="([^"]+)" aria-pressed="(true|false)"[^>]*disabled>(.*?)<\/button>/g)];
  assert.equal(cells.length, rd.SAMPLERS.length * rd.STEPS.length);
  assert.deepEqual(cells.filter((c) => c[2] === "true").map((c) => c[1]), ["ddim-3"]);
  const net = m.loadNet(json("weights-eight.json"));
  const thumbs = Object.fromEntries(cells.map((c) => [c[1], c[3]]));
  for (const s of rd.SAMPLERS) {
    assert.match(thumbs[`${s}-1000`], /runs when/, "1,000-step cells run in the browser");
    for (const k of [10]) {
      const final = rd.runCell(net, { sampler: s, steps: k }, 1).states[k];
      assert.ok(thumbs[`${s}-${k}`].includes(`d="${rd.dotPath(final, 100, 0)}"`), `${s}-${k} thumbnail is that run's result`);
    }
  }
  // One step from pure noise: every sampler returns x0-hat at t = 1000, so the column is identical.
  const one = rd.SAMPLERS.map((s) => thumbs[`${s}-1`]);
  assert.equal(one[0], one[1]);
  assert.equal(one[0], one[2]);
  // The large plot opens on the finished DDIM run, and the timeline reports it.
  const ddim3 = rd.runCell(net, { sampler: "ddim", steps: 3 }, 1).states[3];
  assert.ok(html.includes(`data-part="xt" d="${rd.dotPath(ddim3, rd.BIG, 1)}"`));
  assert.match(html, /role="slider"[^>]*aria-valuemax="3" aria-valuenow="3"/);
  assert.match(html, /<input type="checkbox" name="x0" disabled>/);
  assert.doesNotMatch(html, /\sid="/, "no page-global ids, so two copies can share a page");
});

test("reverse figure opened on a 1,000-step run shows the starting noise until the browser runs it", () => {
  const html = r.render({ mode: "reverse", data: "spiral", sampler: "ddpm", steps: 1000, show: "x0", src: "/w.json" });
  const start = m.gaussians(2 * rd.N_REVERSE, 1);
  assert.ok(html.includes(`data-part="xt" d="${rd.dotPath(start, rd.BIG, 1)}"`));
  assert.match(html, /aria-valuenow="0"/);
  assert.match(html, /<input type="checkbox" name="x0" checked disabled>/);
});

test("timeline: states sit at their timesteps, from t = 1000 down to 0", () => {
  for (const k of [1, 3, 10, 100, 1000]) {
    const ts = m.timesteps(k);
    assert.equal(rd.stateT(k, 0, ts), 1000);
    assert.equal(rd.stateT(k, k, ts), 0);
    for (let j = 1; j <= k; j++) assert.ok(rd.stateT(k, j, ts) < rd.stateT(k, j - 1, ts));
  }
  assert.deepEqual([0, 1, 2, 3].map((j) => rd.stateT(3, j)), [1000, 501, 1, 0]);
  assert.equal(count(rd.timelineInner(10, 4), /class="dfs-step"/g), 11);
});

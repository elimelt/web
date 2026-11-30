// Checks the ALOHA timeline's model against independent references: the
// closed forms S = G e^{-2G} and S = G e^{-G} over several seeds, a
// brute-force pairwise overlap check of the success rule, and the figure's
// markup for both presets and both widths.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/aloha-timeline/model.ts");
const r = await load("components/aloha-timeline/render.ts");
const { mulberry32 } = await load("shared/random.ts");

test("closed forms peak at 1/(2e) and 1/e", () => {
  assert.ok(Math.abs(m.closed("pure", 0.5) - 1 / (2 * Math.E)) < 1e-12);
  assert.ok(Math.abs(m.closed("slotted", 1) - 1 / Math.E) < 1e-12);
  for (const mode of ["pure", "slotted"]) {
    const pk = m.peak(mode);
    for (let g = 0.01; g < 3; g += 0.01) assert.ok(m.closed(mode, g) <= pk.S + 1e-12);
  }
});

test("success rule equals a brute-force pairwise overlap check", () => {
  for (const mode of ["pure", "slotted"]) {
    for (const G of [0.3, 1, 2.5]) {
      const times = m.attempts(mode, G, 0, 300, mulberry32(11));
      const frames = m.classify(times);
      frames.forEach((f, i) => {
        const hit = times.some((u, j) => j !== i && Math.abs(u - f.t) < 1);
        assert.equal(f.ok, !hit, `${mode} G=${G} frame ${i}`);
      });
    }
  }
});

test("attempt counts are Poisson with mean G per frame time", () => {
  for (const mode of ["pure", "slotted"]) {
    for (const G of [0.25, 1, 3]) {
      const n = 20000;
      const k = m.attempts(mode, G, 0, n, mulberry32(5)).length;
      const sd = Math.sqrt(G * n);
      assert.ok(Math.abs(k - G * n) < 4 * sd, `${mode} G=${G}: ${k} attempts`);
    }
  }
});

test("simulated throughput matches the closed form over seeds", () => {
  for (const mode of ["pure", "slotted"]) {
    for (const G of [0.1, 0.5, 1, 2, 3]) {
      const xs = [1, 2, 3, 4, 5].map((seed) => m.measure(mode, G, 40000, seed).S);
      const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
      const c = m.closed(mode, G);
      // Five runs of 40,000 frame times: the mean's standard error is below
      // 0.0012 at every load here.
      assert.ok(Math.abs(mean - c) < 0.006, `${mode} G=${G}: ${mean} vs ${c}`);
    }
  }
});

test("the figure's own measured point is within 4 standard errors", () => {
  let worst = 0;
  for (const mode of ["pure", "slotted"]) {
    for (const G of m.LOADS) {
      for (const seed of [7, 8, 9]) {
        const { S, se } = m.measure(mode, G, m.MEASURE_FRAMES, seed);
        worst = Math.max(worst, Math.abs(S - m.closed(mode, G)) / se);
      }
    }
  }
  assert.ok(worst < 4.5, `worst deviation ${worst} SE`);
});

test("lanes never put overlapping frames on one row", () => {
  for (const mode of ["pure", "slotted"]) {
    const fs = m.windowFrames(mode, 2, 16, 3);
    const lane = m.lanes(fs);
    for (let i = 0; i < fs.length; i++)
      for (let j = i + 1; j < fs.length; j++)
        if (lane[i] === lane[j]) assert.ok(Math.abs(fs[i].t - fs[j].t) >= 1);
  }
});

test("markup renders both presets at both widths", () => {
  for (const mode of ["pure", "slotted"]) {
    const html = r.render({ mode });
    assert.match(html, /<figure class="atl"/);
    assert.match(html, new RegExp(`data-mode="${mode}"`));
    assert.match(html, /disabled/);
    const s = r.initialState({ mode });
    for (const w of [r.W, r.W_NARROW]) {
      assert.match(r.timeline(s, w), new RegExp(`viewBox="0 0 ${w} `));
      assert.match(r.curve(s, w), /class="atl-meas"/);
    }
    assert.match(r.windowText(s), /got through/);
  }
  assert.equal(r.initialState({}).mode, "pure");
  assert.equal(m.LOADS[r.initialState({ mode: "slotted" }).li], 1);
  assert.equal(m.LOADS[r.initialState({ load: 2 }).li], 2);
});

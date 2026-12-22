// Checks the ALOHA vulnerable-period figure against independent references: a
// brute-force interval-overlap check of which frames collide with the dragged
// one, a pointwise check of the safe start times, the closed forms e^{-2G} and
// e^{-G} for the share of safe start times, and the figure's markup.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/aloha-timeline/model.ts");
const r = await load("components/aloha-timeline/render.ts");
const { mulberry32 } = await load("shared/random.ts");

// Two frames of length 1 overlap iff their intervals [a, a+1) and [b, b+1) intersect.
const overlap = (a, b) => Math.min(a + 1, b + 1) - Math.max(a, b) > 0;

test("closed forms: survival e^{-2G} and e^{-G}, throughput peaks at 1/(2e) and 1/e", () => {
  assert.ok(Math.abs(m.closed("pure", 0.5) - 1 / (2 * Math.E)) < 1e-12);
  assert.ok(Math.abs(m.closed("slotted", 1) - 1 / Math.E) < 1e-12);
  assert.equal(m.survival("pure", 1), Math.exp(-2));
  for (let g = 0.01; g < 3; g += 0.01) {
    assert.ok(m.closed("pure", g) <= 1 / (2 * Math.E) + 1e-12);
    assert.ok(m.closed("slotted", g) <= 1 / Math.E + 1e-12);
  }
});

test("hits are exactly the frames whose interval overlaps the dragged frame", () => {
  for (const mode of ["pure", "slotted"]) {
    for (const G of m.LOADS) {
      const starts = m.others(mode, G, -2, 30, 11);
      const rand = mulberry32(3);
      for (let k = 0; k < 200; k++) {
        const t = mode === "slotted" ? Math.floor(rand() * 28) : rand() * 28;
        const got = m.hits(mode, t, starts);
        const want = starts.flatMap((u, i) => (overlap(u, t) ? [i] : []));
        assert.deepEqual(got, want, `${mode} G=${G} t=${t}`);
        const [v0, v1] = m.vulnerable(mode, t);
        for (const i of got) assert.ok(starts[i] >= v0 && starts[i] < v1);
      }
    }
  }
});

test("slotted starts are the pure arrivals moved to the next slot boundary", () => {
  const pure = m.others("pure", 1, -2, 40, 9);
  const slotted = m.others("slotted", 1, -2, 40, 9);
  assert.equal(pure.length, slotted.length);
  pure.forEach((t, i) => {
    assert.ok(Number.isInteger(slotted[i]) && slotted[i] >= t && slotted[i] - t < 1);
  });
});

test("a start time is in the safe set iff a frame starting there meets no other frame", () => {
  for (const mode of ["pure", "slotted"]) {
    for (const G of m.LOADS) {
      const starts = m.others(mode, G, -2, 20, 5);
      const safe = m.safeIntervals(mode, starts, 0, 16);
      // disjoint and ordered
      for (let i = 1; i < safe.length; i++) assert.ok(safe[i][0] >= safe[i - 1][1]);
      const probes = mode === "slotted" ? [...Array(16).keys()] : [...Array(1600).keys()].map((k) => k / 100 + 0.003);
      for (const t of probes) {
        const inSafe = safe.some(([a, b]) => t >= a && t < b);
        assert.equal(inSafe, !starts.some((u) => overlap(u, t)), `${mode} G=${G} t=${t}`);
      }
    }
  }
});

test("the long-run share of safe start times matches e^{-2G} and e^{-G}", () => {
  for (const mode of ["pure", "slotted"]) {
    for (const G of m.LOADS) {
      const xs = [1, 2, 3, 4, 5].map((seed) => m.longRun(mode, G, seed));
      const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
      // Five runs of 4,000 frame times: the safe share's standard error stays below 0.005.
      assert.ok(Math.abs(mean - m.survival(mode, G)) < 0.02, `${mode} G=${G}: ${mean} vs ${m.survival(mode, G)}`);
    }
  }
});

test("lanes never put overlapping frames on one row", () => {
  for (const mode of ["pure", "slotted"]) {
    const fs = m.others(mode, 2, -2, 17, 3);
    const lane = m.lanes(fs);
    for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) if (lane[i] === lane[j]) assert.ok(!overlap(fs[i], fs[j]));
  }
});

test("place keeps the frame in the window and on slot boundaries when slotted", () => {
  assert.equal(r.place("slotted", 3.6, 16), 4);
  assert.equal(r.place("pure", 3.61, 16), 3.6);
  assert.equal(r.place("pure", -2, 16), 0);
  assert.equal(r.place("pure", 40, 10), 9);
});

test("markup: a finished, disabled figure at both widths for both protocols", () => {
  for (const mode of ["pure", "slotted"]) {
    const html = r.render({ mode, load: 0.5 });
    assert.match(html, /<figure class="atl"/);
    assert.ok(!/<(button|select)(?![^>]*disabled)[^>]*>/.test(html), "every control disabled");
    assert.ok(!/NaN|undefined/.test(html));
    const s = r.initialState({ mode });
    for (const w of [r.W, r.W_NARROW]) {
      const svg = r.timeline(s, w);
      assert.match(svg, new RegExp(`viewBox="0 0 ${w} `));
      assert.equal((svg.match(/data-part="me"/g) ?? []).length, 1);
      assert.equal((svg.match(/class="atl-vuln"/g) ?? []).length, 1);
      // one rect per other frame in the window, red exactly for the hits
      const span = r.spanFor(w);
      const starts = r.windowStarts(s, span);
      const shown = starts.filter((u) => u > -1 && u < span);
      const nHit = m.hits(mode, r.place(mode, s.t, span), starts).length;
      assert.equal((svg.match(/class="atl-(other|hit)"/g) ?? []).length, shown.length);
      assert.equal((svg.match(/class="atl-hit"/g) ?? []).length, nHit);
      assert.match(r.readout(s, w), nHit ? /are lost/ : /gets through/);
    }
  }
  // The pure preset's vulnerable band is twice as wide as the slotted one's.
  const band = (mode) => Number(r.timeline(r.initialState({ mode, at: 6 })).match(/class="atl-vuln"[^>]*width="([\d.]+)"/)[1]);
  assert.ok(Math.abs(band("pure") - 2 * band("slotted")) < 0.2);
  assert.equal(r.initialState({}).mode, "pure");
  assert.equal(m.LOADS[r.initialState({ load: 2 }).li], 2);
});

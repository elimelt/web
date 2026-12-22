// Checks the D flip-flop sampler's model against an independent tick-level
// simulation (dff-sampler.fixture.json, written by
// notes/content/hardware/digital-design/sequential-logic-dff-sampler/dff_reference.py):
// every 10-cell waveform on a two-edge clock, random waveforms on a second
// configuration, and random drawn waveforms on the figure's own timeline.
// Properties: Q changes only t_clk-to-Q after an edge, and a change of D
// outside every window never changes Q.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/dff-sampler/model.ts");
const r = await load("components/dff-sampler/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./dff-sampler.fixture.json", import.meta.url)));
const [small, other, figure] = fixture.configs;

const bitsOf = (s) => [...s].map(Number);
const slack = (v) => (Number.isFinite(v) ? v : null);

function check(cfg, cases) {
  for (const [d, q, edges] of cases) {
    const res = m.evaluate(bitsOf(d), cfg);
    assert.equal(res.q.join(""), q, `Q for D=${d}`);
    res.edges.forEach((e, k) => {
      assert.deepEqual([slack(e.setupSlack), slack(e.holdSlack), e.ok], edges[k], `edge ${k} for D=${d}`);
    });
  }
}

test("every 10-cell waveform matches the tick-level reference", () => {
  assert.equal(fixture.exhaustive.length, 1024);
  check(small, fixture.exhaustive);
});

test("another setup, hold and clock-to-Q configuration matches", () => check(other, fixture.other));

test("the figure's timeline matches on random drawn waveforms", () => {
  assert.deepEqual({ ...m.FIGURE }, figure);
  check(figure, fixture.figure);
});

function rng(seed) {
  let x = seed >>> 0 || 1;
  return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

test("Q changes only t_clk-to-Q after an edge; changes outside the windows are invisible to Q", () => {
  const cfg = m.FIGURE;
  const rand = rng(5);
  const outside = [];
  for (let b = 1; b < cfg.cells; b++) if (!cfg.edges.some((e) => b > e - cfg.setup && b < e + cfg.hold)) outside.push(b);
  for (let i = 0; i < 3000; i++) {
    const d = Array.from({ length: cfg.cells }, () => (rand() < 0.5 ? 0 : 1));
    const res = m.evaluate(d, cfg);
    for (let c = 1; c < cfg.cells; c++) {
      if (res.q[c] !== res.q[c - 1]) assert.ok(cfg.edges.some((e) => e + cfg.clkToQ === c), `Q changed at cell ${c}`);
    }
    // a pulse (two changes) placed wholly outside every window leaves Q unchanged
    const at = outside[Math.floor(rand() * outside.length)];
    if (outside.includes(at + 1)) {
      const g = [...d];
      g[at] = g[at] ? 0 : 1;
      if (g[at + 1] !== undefined) {
        const res2 = m.evaluate(g, cfg);
        assert.deepEqual(res2.q, res.q);
      }
    }
  }
  // the setup bound and the hold bound themselves are allowed (t_hold <= t_input <= t_period - t_setup)
  const at = (b) => Array.from({ length: cfg.cells }, (_, i) => (i >= b ? 1 : 0));
  const e = cfg.edges[1];
  assert.equal(m.evaluate(at(e - cfg.setup), cfg).edges[1].ok, true);
  assert.equal(m.evaluate(at(e - cfg.setup + 1), cfg).edges[1].ok, false);
  assert.equal(m.evaluate(at(e + cfg.hold), cfg).edges[1].ok, true);
  assert.equal(m.evaluate(at(e), cfg).edges[1].ok, false);
});

test("render returns the finished figure with controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="dff-sampler"/);
  assert.ok(!/<button(?![^>]*disabled)/.test(html), "every button disabled");
  assert.ok(!/tabindex="0"/.test(html), "the waveform takes no focus before the script runs");
  assert.equal((html.match(/<svg class="dff-sampler-svg/g) || []).length, 2, "page and phone layouts");
  // the opening waveform: clean, clean, then a setup violation
  assert.equal((html.match(/data-ok="true"/g) || []).length, 2);
  assert.match(html, /setup slack −0\.5 ns/);
});

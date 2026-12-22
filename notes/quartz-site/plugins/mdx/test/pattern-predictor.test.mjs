// Checks the pattern predictor's three simulated predictors against the
// independent Python implementation in pattern-predictor.gen.py (exact
// misprediction counts and first predictions for 19 periodic patterns at
// every history length, and for one random sequence), then against closed
// forms: TTTN under a two-bit counter mispredicts 1 in 4; random outcomes at
// p = 0.5 tend to 50%; a period-p pattern under the local predictor with
// h >= p - 1 tends to 0; and the sorted and random presets reproduce the
// note's 0.85 and 2.75 ns per element.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/pattern-predictor/model.ts");
const { render } = await load("components/pattern-predictor/render.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "pattern-predictor.fixture.json"), "utf8"));

test("periodic patterns match the Python predictors exactly", () => {
  for (const c of fixture.periodic) {
    const { outs, from } = m.outcomes(m.parse(c.pattern));
    assert.equal(outs.length - from, c.measured);
    for (const name of m.NAMES) {
      const r = m.simulate(name, outs, from, c.h);
      const where = `${c.pattern} h=${c.h} ${name}`;
      assert.equal(r.ifMisses, c[name].ifMisses, where);
      assert.equal(r.loopMisses, c[name].loopMisses, where);
      assert.deepEqual(r.first, c[name].first, where);
    }
  }
});

test("a random sequence matches the Python predictors exactly", () => {
  const outs = Uint8Array.from([...fixture.random.outcomes].map((c) => (c === "T" ? 1 : 0)));
  for (const c of fixture.random.cases)
    for (const name of m.NAMES) {
      const r = m.simulate(name, outs, m.WARMUP, c.h);
      assert.equal(r.ifMisses, c[name].ifMisses, `${name} h=${c.h}`);
      assert.equal(r.loopMisses, c[name].loopMisses, `${name} h=${c.h}`);
    }
});

test("closed forms", () => {
  const two = (pat, h = 4) => m.simulateAll(m.parse(pat), h).results[0];
  assert.equal(two("TTTN").rate, 0.25);
  assert.equal(two("TN").rate, 0.5); // a two-bit counter at 2 or 3 alternates and always predicts taken
  // Random outcomes: the two-bit counter's miss rate is that of its four-state
  // Markov chain, solved exactly here; at p = 0.5 every predictor tends to 50%.
  for (const q of [0.5, 0.2, 0.8]) {
    const P = [[1 - q, q, 0, 0], [1 - q, 0, q, 0], [0, 1 - q, 0, q], [0, 0, 1 - q, q]];
    let pi = [0.25, 0.25, 0.25, 0.25];
    for (let it = 0; it < 2000; it++) pi = [0, 1, 2, 3].map((j) => pi.reduce((acc, v, i) => acc + v * P[i][j], 0));
    const exact = (pi[0] + pi[1]) * q + (pi[2] + pi[3]) * (1 - q);
    const r = m.simulateAll({ kind: "random" }, 4, q).results;
    assert.ok(Math.abs(r[0].ifMisses / r[0].measured - exact) < 0.006, `two-bit at p=${q}: ${r[0].ifMisses / r[0].measured} vs ${exact}`);
    if (q === 0.5) for (const x of r) assert.ok(Math.abs(x.ifMisses / x.measured - 0.5) < 0.01, x.name);
  }
  // Local history of h >= p - 1 outcomes identifies the phase of any period-p pattern.
  let x = 99;
  const rand = () => ((x = (x * 1103515245 + 12345) >>> 0), x / 2 ** 32);
  for (let k = 0; k < 300; k++) {
    const p = 1 + Math.floor(rand() * 9);
    const pat = Array.from({ length: p }, () => (rand() < 0.5 ? "T" : "N")).join("");
    for (let h = Math.max(1, p - 1); h <= m.MAX_H; h++) assert.equal(m.simulateAll(m.parse(pat), h).results[2].rate, 0, `${pat} h=${h}`);
  }
});

test("the sorted and random presets reproduce the measured times", () => {
  const sorted = m.simulateAll(m.parse("sorted"), 4).results;
  for (const r of sorted) assert.ok(Math.abs(m.nsPerElement(r.rate) - 0.85) < 0.005, r.name);
  const random = m.simulateAll(m.parse("r"), 4, 0.5).results;
  for (const r of random) assert.ok(Math.abs(m.nsPerElement(r.rate) - 2.75) < 0.03, r.name);
  assert.ok(Math.abs(m.NS_PER_MISS - 3.8) < 1e-9);
});

test("parse accepts T/N patterns, r and sorted, and rejects anything else", () => {
  assert.deepEqual(m.parse("t t n"), { kind: "periodic", cells: [true, true, false] });
  assert.deepEqual(m.parse("R"), { kind: "random" });
  assert.equal(m.parse("TX"), null);
  assert.equal(m.parse(""), null);
  assert.equal(m.parse("T".repeat(25)), null);
});

test("render returns the finished figure with its controls disabled", () => {
  const html = render({});
  assert.match(html, /<figure class="pattern-predictor"/);
  for (const tag of html.match(/<(input|button|select)\b[^>]*>/g)) assert.match(tag, /disabled/, tag);
  assert.equal((html.match(/data-part="card-/g) ?? []).length, 3);
  assert.match(html, /Mispredicts <strong>25\.0%<\/strong>/);
  assert.match(html, /pattern-predictor-tl-32/);
  assert.match(html, /pattern-predictor-tl-16/);
});

// Checks the watch-time odds figure: its Newton fit of watch-time-weighted
// logistic regression against the closed form sum(T) / (N - k) from the note,
// against a NumPy IRLS fit on random logs (watch-time-odds.fixture.json), and
// against the note's worked example.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/watch-time-odds/model.ts");
const r = await load("components/watch-time-odds/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./watch-time-odds.fixture.json", import.meta.url)));

const close = (a, b, rel = 1e-9) => Math.abs(a - b) <= rel * Math.max(1, Math.abs(b));

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("fitted odds equal sum(T) / (N - k) on random logs", () => {
  const rand = rng(7);
  for (let trial = 0; trial < 500; trial++) {
    const logs = [0, 1].map(() => {
      const n = 2 + Math.floor(rand() * 40);
      return Array.from({ length: n }, () => (rand() < rand() ? 1 + Math.floor(rand() * 600) : null));
    });
    const f = m.fit(logs);
    logs.forEach((log, v) => {
      const s = m.stats(log);
      if (s.k === 0) assert.equal(f.odds[v], 0);
      else if (s.k === s.n) assert.equal(f.odds[v], Infinity);
      else assert.ok(close(f.odds[v], s.sumT / (s.n - s.k)), `${f.odds[v]} vs ${s.sumT / (s.n - s.k)}`);
    });
    assert.ok(f.converged);
  }
});

test("fitted odds match the NumPy IRLS fixture", () => {
  assert.ok(fixture.cases.length >= 50);
  for (const c of fixture.cases) {
    const f = m.fit(c.logs);
    c.odds.forEach((o, v) => assert.ok(close(f.odds[v], o, 1e-8), `${f.odds[v]} vs ${o}`));
  }
});

test("the note's example: 1,000 impressions, 50 clicks of 200 s", () => {
  const log = Array.from({ length: 1000 }, (_, i) => (i % 20 === 0 ? 200 : null));
  const s = m.stats(log);
  assert.equal(s.k, 50);
  assert.equal(s.et, 10);
  const f = m.fit([log]);
  assert.ok(close(f.odds[0], 10000 / 950));
  assert.equal(f.odds[0].toFixed(1), "10.5");
  // 1/(1-P) ~ 1.05, and E[T](1+P) = 10.5 as well
  assert.ok(close(f.odds[0] / s.et, 1 / 0.95));
  assert.ok(close(s.approx, 10.5));
  // the same click-through rate with 20 s per click scores one tenth as high
  const short = log.map((t) => (t === null ? null : 20));
  assert.ok(close(m.fit([short]).odds[0], f.odds[0] / 10));
});

test("the opening logs reproduce the note's numbers and reorder the videos", () => {
  const logs = m.opening();
  const f = m.fit(logs);
  assert.ok(close(f.odds[0], 200 / 19));
  assert.equal(m.stats(logs[0]).ctr, 0.05);
  assert.deepEqual(m.rank(logs.map((l) => m.stats(l).ctr)), [1, 0]);
  assert.deepEqual(m.rank(f.odds), [0, 1]);
});

test("the approximation error grows with CTR: odds / E[T] = 1 / (1 - P)", () => {
  for (let k = 1; k < 20; k++) {
    const log = Array.from({ length: 20 }, (_, i) => (i < k ? 100 : null));
    const s = m.stats(log);
    const odds = m.fit([log]).odds[0];
    assert.ok(close(odds / s.et, 1 / (1 - s.ctr)));
    assert.ok(odds >= s.approx - 1e-9, "E[T](1+P) never exceeds the odds");
  }
});

test("editing helpers clamp and toggle", () => {
  const log = [null, 50];
  assert.deepEqual(m.toggle(log, 0), [m.T_DEFAULT, 50]);
  assert.deepEqual(m.toggle(log, 1), [null, null]);
  assert.deepEqual(m.setTime(log, 0, 9999), [m.T_MAX, 50]);
  assert.deepEqual(m.setTime(log, 1, -5), [null, 1]);
});

test("render: finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="watch-time-odds">/);
  assert.equal((html.match(/class="wto-col/g) || []).length, 2 * m.IMPRESSIONS);
  assert.equal((html.match(/tabindex="0"/g) || []).length, 0);
  assert.match(html, /<button type="button" name="reset" disabled>/);
  assert.match(html, /<td class="wto-odds">10\.5<\/td>/);
  assert.match(html, /Ranked by CTR: <strong>B, then A<\/strong>\. Ranked by fitted odds: <strong>A, then B<\/strong>/);
  assert.doesNotMatch(html, /\bid="/);
  assert.doesNotMatch(html, /—/);
});

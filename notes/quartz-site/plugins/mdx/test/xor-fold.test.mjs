// Checks the XOR fold model against the note's table for the Goodfellow
// weights, against scipy's linprog on random hidden layers (xor-fold.gen.py
// writes the fixture), and against a brute-force search over output-line
// directions for random placements drawn as the figure draws them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { load } from "./load.mjs";

const m = await load("components/xor-fold/model.ts");
const r = await load("components/xor-fold/render.ts");
const { mulberry32 } = await load("shared/random.ts");
const here = path.dirname(fileURLToPath(import.meta.url));
const fixture = JSON.parse(readFileSync(path.join(here, "xor-fold.fixture.json"), "utf8"));

const satisfies = (H, sep) => H.every((h, i) => (2 * m.XOR[i] - 1) * (sep.v[0] * h[0] + sep.v[1] * h[1] + sep.c) >= 1 - 1e-7);

test("the note's table for the Goodfellow weights", () => {
  const { H, sep } = m.analyze(m.GOODFELLOW);
  assert.deepEqual(H, [[0, 0], [1, 0], [1, 0], [2, 1]]);
  assert.ok(sep.ok && satisfies(H, sep));
  // The note's output y = h1 - 2 h2 gives 0, 1, 1, 0.
  assert.deepEqual(H.map((h) => h[0] - 2 * h[1]), [0, 1, 1, 0]);
});

test("feasibility matches scipy linprog", () => {
  let yes = 0;
  for (const c of fixture) {
    const units = [0, 1].map((k) => ({ w: c.W[k], b: c.b[k] }));
    const { H, sep } = m.analyze(units);
    H.forEach((h, i) => h.forEach((v, j) => assert.ok(Math.abs(v - c.H[i][j]) < 1e-9)));
    assert.equal(sep.ok, c.separable, JSON.stringify(c));
    if (sep.ok) assert.ok(satisfies(H, sep));
    yes += sep.ok;
  }
  assert.ok(yes > 20);
});

/** Largest gap between the classes' projections over 2880 directions, or -1. */
function bruteGap(H) {
  let best = -Infinity;
  for (let k = 0; k < 2880; k++) {
    const th = (2 * Math.PI * k) / 2880;
    const d = [Math.cos(th), Math.sin(th)];
    const proj = H.map((h) => d[0] * h[0] + d[1] * h[1]);
    const lo1 = Math.min(...proj.filter((_, i) => m.XOR[i] === 1));
    const hi0 = Math.max(...proj.filter((_, i) => m.XOR[i] === 0));
    best = Math.max(best, lo1 - hi0);
  }
  return best;
}

test("feasibility matches a brute-force search over output directions", () => {
  const rand = mulberry32(99);
  let yes = 0;
  for (let t = 0; t < 600; t++) {
    const units = [m.randomUnit(rand), m.randomUnit(rand)];
    const { H, sep } = m.analyze(units);
    const gap = bruteGap(H);
    if (gap > 1e-6) assert.ok(sep.ok, "brute force found a line");
    if (sep.ok) {
      assert.ok(satisfies(H, sep));
      // The LP's line has margin 1 / |v| on each side; brute force finds a gap at least that wide, up to grid error.
      const margin = 2 / Math.hypot(sep.v[0], sep.v[1]);
      assert.ok(gap > 0 || margin < 1e-3, `lp says separable, gap ${gap}`);
      yes++;
    } else {
      assert.ok(gap <= 1e-9, `lp says no, gap ${gap}`);
      if (sep.reason.kind === "collide") {
        const { i, j } = sep.reason;
        assert.notEqual(m.XOR[i], m.XOR[j]);
        assert.ok(Math.abs(H[i][0] - H[j][0]) < 1e-7 && Math.abs(H[i][1] - H[j][1]) < 1e-7);
      }
    }
  }
  assert.ok(yes > 60 && yes < 540);
});

test("the build's separable share is the brute-force share", () => {
  const a = m.separableShare(mulberry32(r.SHARE_SEED), 4000);
  const rand = mulberry32(r.SHARE_SEED);
  let ok = 0;
  for (let t = 0; t < 4000; t++) {
    const units = [m.randomUnit(rand), m.randomUnit(rand)];
    if (bruteGap(m.analyze(units).H) > 1e-9) ok++;
  }
  assert.ok(Math.abs(a - ok / 4000) <= 2 / 4000, `${a} vs ${ok / 4000}`);
});

test("handles round-trip to units", () => {
  for (const u of m.GOODFELLOW) {
    const back = r.toUnit(r.fromUnit(u));
    assert.ok(Math.abs(back.b - u.b) < 1e-12 && back.w[0] === u.w[0] && back.w[1] === u.w[1]);
  }
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="xor-fold">/);
  assert.ok(html.includes("xor-fold-out") && html.includes("Separable in hidden space"));
  assert.match(html, /\d+\.\d% leave the classes separable/);
  const buttons = html.match(/<button\b[^>]*>/g);
  assert.equal(buttons.length, 2);
  for (const b of buttons) assert.match(b, /disabled/);
  assert.equal((html.match(/data-h="/g) ?? []).length, 4);
});

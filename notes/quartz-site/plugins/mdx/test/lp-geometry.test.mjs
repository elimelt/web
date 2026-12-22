// Checks the LP geometry figure against lp-geometry.fixture.json, written by
// lp-geometry.gen.py: 400 random LPs solved exactly in Python by brute-force
// vertex enumeration for the primal and basic-solution enumeration for the
// dual. Also checks dual feasibility, complementary slackness and equal
// objectives for the prices the figure shows, and the note's example.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/lp-geometry/model.ts");
const r = await load("components/lp-geometry/render.ts");
const cases = JSON.parse(readFileSync(new URL("./lp-geometry.fixture.json", import.meta.url), "utf8"));
const frac = (s) => {
  const [n, d = "1"] = s.split("/");
  return m.q(Number(n), Number(d));
};
const rowsOf = (cs) => cs.A.map((a, i) => ({ a, b: cs.b[i] }));

test("status, optimum and optimal vertices match the Python brute force", () => {
  for (const cs of cases) {
    const s = m.solveRows(rowsOf(cs), cs.c);
    assert.equal(s.status, cs.primal.status, JSON.stringify(cs));
    if (s.status !== "optimal") continue;
    assert.equal(m.qcmp(s.z, frac(cs.primal.z)), 0);
    const got = s.opt.map((i) => s.vertices[i].x.map(m.qstr).join(",")).sort();
    const want = cs.primal.opt.map((x) => x.map((v) => m.qstr(frac(v))).join(",")).sort();
    assert.deepEqual(got, want);
  }
});

test("the prices are dual feasible, complementary and match the dual optimum", () => {
  let checked = 0;
  for (const cs of cases) {
    const rows = rowsOf(cs);
    const s = m.solveRows(rows, cs.c);
    if (s.status !== "optimal") continue;
    const y = s.y;
    assert.ok(y, JSON.stringify(cs));
    for (const yi of y) assert.ok(yi.n >= 0);
    for (let j = 0; j < 2; j++) assert.ok(m.qv(y.reduce((acc, yi, i) => m.q(acc.n * yi.d + rows[i].a[j] * yi.n * acc.d, acc.d * yi.d), m.q(0))) >= cs.c[j] - 1e-12);
    const dz = m.dualObjective(rows, y);
    assert.equal(m.qcmp(dz, s.z), 0);
    assert.equal(m.qcmp(dz, frac(cs.dual)), 0);
    const v = s.vertices[s.opt[0]];
    y.forEach((yi, i) => {
      if (yi.n !== 0) assert.ok(v.tight.includes(i), "a positive price sits on a tight constraint");
    });
    checked += 1;
  }
  assert.ok(checked > 250);
});

test("constraint lines become the intended integer rows", () => {
  assert.deepEqual(m.PRESET.lines.map(m.row), [
    { a: [2, 1], b: 8 },
    { a: [1, 2], b: 7 },
    { a: [0, 1], b: 3 },
  ]);
  // Every grid point pair gives a row whose line passes through both points.
  for (let k = 0; k < 500; k++) {
    const p = [((k * 7) % 19) / 2, ((k * 11) % 19) / 2];
    const qq = [((k * 5 + 3) % 19) / 2, ((k * 13 + 1) % 19) / 2];
    if (p[0] === qq[0] && p[1] === qq[1]) continue;
    const { a, b } = m.row({ p, q: qq });
    assert.ok(Math.abs(a[0] * p[0] + a[1] * p[1] - b) < 1e-9 && Math.abs(a[0] * qq[0] + a[1] * qq[1] - b) < 1e-9);
  }
});

test("the note's example ends at (3, 2) with y = (4/3, 1/3, 0) and value 13", () => {
  const s = m.solve(m.PRESET.lines, m.PRESET.c);
  assert.deepEqual(s.vertices[s.opt[0]].x.map(m.qstr), ["3", "2"]);
  assert.deepEqual(s.y.map(m.qstr), ["4/3", "1/3", "0"]);
  assert.equal(m.qstr(s.z), "13");
});

test("render returns the finished figure with its controls disabled", () => {
  const html = r.render({});
  assert.match(html, /^<figure class="lpg"/);
  assert.equal((html.match(/class="lpg-handle/g) ?? []).length, 7);
  assert.equal((html.match(/aria-disabled="true"/g) ?? []).length, 7);
  assert.doesNotMatch(html, /tabindex="0"/);
  assert.match(html, /4\/3/);
  assert.match(html, /13/);
});

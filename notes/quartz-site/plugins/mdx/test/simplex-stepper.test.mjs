// Checks the simplex stepper's exact dictionary simplex against independent
// references: brute-force vertex enumeration in floating point on random LPs
// (every basis of the constraints, solved by Gaussian elimination), HiGHS via
// scipy.optimize.linprog on the presets (the fixture, written by
// notes/content/algorithms/optimization/linear-programming-experiments/figure_reference.py),
// the 2^k − 1 pivots of Dantzig's rule on the Klee–Minty cube, and Beale's
// cycling example, on which Bland's rule must terminate.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/simplex-stepper/model.ts");
const r = await load("components/simplex-stepper/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./simplex-stepper.fixture.json", import.meta.url)));

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Solves a square system by Gaussian elimination with partial pivoting; null if singular. */
function gauss(M, v) {
  const n = v.length;
  const A = M.map((row, i) => [...row, v[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
    if (Math.abs(A[p][c]) < 1e-9) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let i = 0; i < n; i++) {
      if (i === c) continue;
      const f = A[i][c] / A[c][c];
      for (let k = c; k <= n; k++) A[i][k] -= f * A[c][k];
    }
  }
  return A.map((row, i) => row[n] / row[i]);
}

function* subsets(N, k, start = 0, acc = []) {
  if (acc.length === k) {
    yield acc;
    return;
  }
  for (let i = start; i < N; i++) yield* subsets(N, k, i + 1, [...acc, i]);
}

/** Best objective over all vertices of {Ax ≤ b, x ≥ 0}. */
function bruteForce(lp) {
  const n = lp.c.length;
  const rows = [...lp.A.map((a, i) => [a, lp.b[i]]), ...lp.c.map((_, j) => [lp.c.map((_, k) => (k === j ? -1 : 0)), 0])];
  let best = -Infinity;
  for (const S of subsets(rows.length, n)) {
    const x = gauss(S.map((i) => rows[i][0]), S.map((i) => rows[i][1]));
    if (!x) continue;
    if (rows.every(([a, b]) => a.reduce((s, v, j) => s + v * x[j], 0) <= b + 1e-7)) best = Math.max(best, lp.c.reduce((s, v, j) => s + v * x[j], 0));
  }
  return best;
}

const dot = (u, v) => u.reduce((s, a, j) => m.add(s, m.mul(m.q(a), v[j])), m.ZERO);

function checkRun(lp, run) {
  const n = lp.c.length;
  let prev = null;
  for (const s of run.steps) {
    // every dictionary is a basic feasible solution with z = c·x
    for (const b of s.dict.beta) assert.ok(m.sign(b) >= 0, "basic variable negative");
    s.x.forEach((v) => assert.ok(m.sign(v) >= 0));
    lp.A.forEach((a, i) => assert.ok(m.cmp(dot(a, s.x), m.q(lp.b[i])) <= 0, "constraint violated"));
    assert.deepEqual(dot(lp.c, s.x), s.dict.zeta);
    if (prev) assert.ok(m.cmp(s.dict.zeta, prev) >= 0, "objective decreased");
    prev = s.dict.zeta;
  }
  if (run.status === "optimal") {
    // the dual certificate: y ≥ 0, Aᵀy ≥ c, b·y = z
    run.y.forEach((v) => assert.ok(m.sign(v) >= 0));
    for (let j = 0; j < n; j++) {
      const col = lp.A.map((a) => a[j]);
      assert.ok(m.cmp(dot(col, run.y), m.q(lp.c[j])) >= 0, "dual infeasible");
    }
    assert.deepEqual(dot(lp.b, run.y), run.steps.at(-1).dict.zeta);
  }
}

test("random LPs: optimum matches vertex enumeration under every rule", () => {
  const rand = rng(11);
  let unbounded = 0;
  let solved = 0;
  for (let t = 0; t < 300; t++) {
    const n = 2 + Math.floor(rand() * 3);
    const mm = 2 + Math.floor(rand() * 4);
    const int = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
    const lp = {
      c: Array.from({ length: n }, () => int(-3, 6)),
      A: Array.from({ length: mm }, () => Array.from({ length: n }, () => int(-2, 6))),
      b: Array.from({ length: mm }, () => int(0, 12)),
    };
    const values = [];
    for (const rule of m.RULES) {
      const run = m.solve(lp, rule, 500);
      assert.notEqual(run.status, "limit", `rule ${rule} hit the limit`);
      checkRun(lp, run);
      if (run.status === "unbounded") {
        values.push(Infinity);
        // the ray: entering variable increases, basic variables change by alpha column
        const s = run.steps.at(-1);
        const e = s.enter;
        const ray = Array(n).fill(0);
        if (e < n) ray[e] = 1;
        s.dict.basis.forEach((v, i) => {
          if (v < n) ray[v] = m.toNumber(s.dict.alpha[i][e]);
        });
        assert.ok(ray.every((v) => v >= -1e-12));
        lp.A.forEach((a) => assert.ok(a.reduce((acc, v, j) => acc + v * ray[j], 0) <= 1e-9));
        assert.ok(lp.c.reduce((acc, v, j) => acc + v * ray[j], 0) > 0);
      } else values.push(m.toNumber(run.steps.at(-1).dict.zeta));
    }
    assert.equal(new Set(values.map((v) => (Number.isFinite(v) ? v.toFixed(9) : "inf"))).size, 1, "rules disagree");
    if (Number.isFinite(values[0])) {
      solved++;
      // A bounded LP attains its optimum at a vertex of the polyhedron.
      assert.ok(Math.abs(values[0] - bruteForce(lp)) < 1e-7, `vertex enumeration disagrees on ${JSON.stringify(lp)}`);
    } else unbounded++;
  }
  assert.ok(solved > 150 && unbounded > 10, `solved ${solved}, unbounded ${unbounded}`);
});

test("presets match HiGHS (scipy.optimize.linprog) values, points and duals", () => {
  for (const [key, ref] of Object.entries(fixture.presets)) {
    const p = m.presets[key];
    const run = m.solve(p.lp, p.rule);
    assert.equal(run.status, "optimal");
    checkRun(p.lp, run);
    const last = run.steps.at(-1);
    assert.ok(Math.abs(m.toNumber(last.dict.zeta) - ref.value) < 1e-9, key);
    last.x.forEach((v, j) => assert.ok(Math.abs(m.toNumber(v) - ref.x[j]) < 1e-9, `${key} x`));
    // At a degenerate optimum the duals need not be unique (checkRun has
    // already verified that ours are dual optimal); elsewhere they must agree.
    if (key !== "degenerate") run.y.forEach((v, i) => assert.ok(Math.abs(m.toNumber(v) - ref.y[i]) < 1e-9, `${key} y`));
  }
});

test("every objective direction of every preset matches HiGHS", () => {
  for (const [key, refs] of Object.entries(fixture.directions)) {
    const p = m.presets[key];
    m.DIRECTIONS.forEach(([a, b], i) => {
      const lp = { ...p.lp, c: [a, b] };
      for (const rule of m.RULES) {
        const run = m.solve(lp, rule);
        assert.equal(run.status, "optimal");
        assert.ok(Math.abs(m.toNumber(run.steps.at(-1).dict.zeta) - refs[i]) < 1e-9, `${key} c=(${a},${b}) ${rule}`);
      }
    });
  }
});

test("Dantzig's rule takes 2^k − 1 pivots on the Klee–Minty cube", () => {
  for (let k = 1; k <= 9; k++) {
    const run = m.solve(m.kleeMinty(k), "dantzig");
    assert.equal(run.status, "optimal");
    assert.equal(m.pivots(run), 2 ** k - 1);
    assert.deepEqual(run.steps.at(-1).dict.zeta, m.q(5 ** k));
    assert.ok(Math.abs(m.toNumber(run.steps.at(-1).dict.zeta) - fixture.kleeMinty[k - 1]) < 1e-6);
  }
  assert.equal(m.pivots(m.solve(m.kleeMinty(2), "greatest")), 1);
});

test("Bland's rule terminates on Beale's cycling example; Dantzig's rule cycles", () => {
  // Chvátal, Linear Programming (1983), Chapter 3.
  const lp = { c: [10, -57, -9, -24], A: [[0.5, -5.5, -2.5, 9], [0.5, -1.5, -0.5, 1], [1, 0, 0, 0]], b: [0, 0, 1] };
  const bland = m.solve(lp, "bland", 200);
  assert.equal(bland.status, "optimal");
  checkRun(lp, bland);
  assert.equal(m.toNumber(bland.steps.at(-1).dict.zeta), 1);
  const dantzig = m.solve(lp, "dantzig", 200);
  assert.equal(dantzig.status, "limit");
  // a true cycle: the sixth pivot returns to the starting basis
  const bases = dantzig.steps.map((s) => [...s.dict.basis].sort().join());
  assert.equal(bases.indexOf(bases[0], 1), 6);
});

test("degenerate preset makes one degenerate pivot", () => {
  const p = m.presets.degenerate;
  const run = m.solve(p.lp, p.rule);
  const degenerate = run.steps.filter((s) => s.row !== null && m.isZero(s.ratios[s.row]));
  assert.equal(degenerate.length, 1);
  assert.match(r.headline(run, run.steps.indexOf(degenerate[0])).text, /degenerate/);
});

test("normal cone weights reproduce c at every dictionary", () => {
  for (const key of Object.keys(m.presets)) {
    const p = m.presets[key];
    const run = m.solve(p.lp, p.rule);
    for (const s of run.steps) {
      const cone = m.normalCone(p.lp, s.dict);
      assert.equal(cone.length, 2);
      for (let j = 0; j < 2; j++) {
        const sum = cone.reduce((acc, c) => m.add(acc, m.mul(c.weight, m.q(c.normal[j]))), m.ZERO);
        assert.deepEqual(sum, m.q(p.lp.c[j]));
      }
      assert.equal(cone.every((c) => m.sign(c.weight) >= 0), s.enter === null);
    }
  }
});

test("render produces the figure for each preset and twice-safe markup", () => {
  for (const key of Object.keys(m.presets)) {
    const html = r.render({ preset: key });
    assert.match(html, /<figure class="sx" data-preset=/);
    assert.match(html, /<svg class="sx-svg"/);
    assert.match(html, /disabled/);
  }
  assert.match(r.render({ preset: "nope" }), /data-preset="production"/);
});

// Checks the pivot-choice figure's row reduction against independent references: sympy's
// Matrix.rref() on the presets and on random integer augmented matrices, and
// Python's decimal module (3 significant digits, half to even) running the same
// sequence of row operations (the fixture, written by
// notes/content/math/linear-algebra/elementry-linear-algebra-experiments/figure_reference.py).
// It also checks that each step is the elementary operation it names, and the
// solution sets of the presets.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";

const m = await load("components/row-reduce/model.ts");
const r = await load("components/row-reduce/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./row-reduce.fixture.json", import.meta.url)));

const Q = (s) => {
  const [n, d = "1"] = String(s).split("/");
  return m.q(BigInt(n), BigInt(d));
};
const str = (a) => (a.d === 1n ? `${a.n}` : `${a.n}/${a.d}`);
const mat = (M) => M.map((row) => row.map(str));

test("exact reduction matches sympy's rref under both pivot rules", () => {
  assert.ok(fixture.rref.length >= 150);
  for (const c of fixture.rref) {
    const A = c.input.map((row) => row.map(Q));
    for (const rule of m.RULES) {
      const run = m.reduce(A, rule, "exact");
      const last = run.steps[run.steps.length - 1];
      assert.deepEqual(mat(last.M), c.rref, `${c.name} ${rule}`);
      assert.deepEqual(last.pivots.map((p) => p[1]), c.pivots, `${c.name} ${rule} pivots`);
    }
  }
});

test("3-digit reduction matches Python's decimal module step for step", () => {
  for (const c of fixture.decimal) {
    const A = c.input.map((row) => row.map(Q));
    const run = m.reduce(A, c.rule, "sig3");
    const ops = run.steps.slice(1).map((s) => {
      const o = s.op;
      if (o.kind === "swap") return ["swap", o.i, o.j];
      if (o.kind === "add") return ["add", o.target, o.source, str(o.factor)];
      return ["scale", o.row, str(o.by)];
    });
    assert.deepEqual(ops, c.ops, `${c.name} ${c.rule}`);
    assert.deepEqual(mat(run.steps[run.steps.length - 1].M), c.final, `${c.name} ${c.rule}`);
  }
});

test("each exact step applies the operation it names to the previous matrix", () => {
  const cases = [...Object.values(m.PRESETS).map((p) => m.parseRows(p.rows)), ...fixture.rref.slice(0, 60).map((c) => c.input.map((row) => row.map(Q)))];
  for (const A of cases) {
    for (const rule of m.RULES) {
      const run = m.reduce(A, rule, "exact");
      for (let k = 1; k < run.steps.length; k++) {
        const P = run.steps[k - 1].M.map((row) => row.slice());
        const o = run.steps[k].op;
        if (o.kind === "swap") [P[o.i], P[o.j]] = [P[o.j], P[o.i]];
        else if (o.kind === "scale") {
          assert.ok(!m.isZero(o.by));
          P[o.row] = P[o.row].map((a) => m.div(a, o.by));
        } else {
          assert.notEqual(o.target, o.source);
          P[o.target] = P[o.target].map((a, j) => m.sub(a, m.mul(o.factor, P[o.source][j])));
        }
        assert.deepEqual(mat(run.steps[k].M), mat(P));
      }
      // every intermediate matrix is row equivalent: same RREF
      const final = mat(run.steps[run.steps.length - 1].M);
      for (const s of run.steps) {
        const again = m.reduce(s.M, rule, "exact");
        assert.deepEqual(mat(again.steps[again.steps.length - 1].M), final);
      }
      // the forward phase ends in row echelon form, and only there
      const ech = run.steps.findIndex((s) => s.echelon);
      assert.ok(ech >= 0);
      assert.ok(run.steps.slice(ech + 1).every((s) => s.phase === "backward"));
      assert.ok(run.steps.slice(1, ech + 1).every((s) => s.phase === "forward"));
    }
  }
});

test("solution sets of the presets", () => {
  const run = (key, rule, arith) => {
    const p = m.PRESETS[key];
    return m.reduce(m.parseRows(p.rows), rule ?? p.rule, arith ?? p.arith).solution;
  };
  const u = run("unique");
  assert.equal(u.kind, "unique");
  assert.deepEqual(u.x.map(str), ["2", "3", "-1"]);
  const f = run("free");
  assert.equal(f.kind, "infinite");
  assert.deepEqual(f.particular.map(str), ["4", "0", "1"]);
  assert.deepEqual(f.free, [1]);
  assert.deepEqual(f.dirs[0].map(str), ["-2", "1", "0"]);
  assert.deepEqual(run("inconsistent"), { kind: "none", row: 2 });
  assert.deepEqual(run("zero-pivot").x.map(str), ["1", "2", "1"]);
  assert.deepEqual(run("small-pivot", "first").x.map(str), ["0", "2", "0"]);
  assert.deepEqual(run("small-pivot", "partial").x.map(str), ["1", "1", "1"]);
  assert.deepEqual(run("small-pivot", "first", "exact").x.map(str), ["1000/999", "2995/2997", "2996/2997"]);
  // a swap is needed in the zero-pivot preset under the first-nonzero rule
  const z = m.reduce(m.parseRows(m.PRESETS["zero-pivot"].rows), "first", "exact");
  assert.equal(z.steps[1].op.kind, "swap");
});

test("rounding to significant digits, half to even", () => {
  const R = (s, p = 3) => str(m.roundSig(Q(s), p));
  assert.equal(R("2005/1000"), "2");
  assert.equal(R("2015/1000"), "101/50");
  assert.equal(R("-9995/10"), "-1000");
  assert.equal(R("1/3"), "333/1000");
  assert.equal(R("2/3", 4), "6667/10000");
  assert.equal(R("123456"), "123000");
  assert.equal(R("1/7000"), "143/1000000");
  assert.equal(m.fmtDec(Q("1/1000"), 3), "0.001");
  assert.equal(m.fmtDec(Q("-999"), 3), "−999");
  assert.equal(m.fmtDec(Q("1000"), 3), "1000");
  assert.equal(m.fmtDec(Q("123456"), 3), "1.23×10⁵");
  assert.equal(m.fmtDec(Q("1/7000"), 3), "1.43×10⁻⁴");
  assert.equal(m.fmtDec(Q("2995/2997"), 4), "0.9993");
  assert.equal(m.fmtDec(Q("25/10"), 3), "2.5");
});

test("parsing entries", () => {
  assert.equal(str(m.parseEntry("−3")), "-3");
  assert.equal(str(m.parseEntry(" 0.25 ")), "1/4");
  assert.equal(str(m.parseEntry("-1/3")), "-1/3");
  for (const bad of ["", "x", "1/0", "1e3", "1234", "0.0001", "--1"]) assert.equal(m.parseEntry(bad), null, bad);
});

test("explicit picks reproduce both pivot rules", () => {
  const cases = [...Object.values(m.PRESETS).map((p) => m.parseRows(p.rows)), ...fixture.rref.slice(0, 80).map((c) => c.input.map((row) => row.map(Q)))];
  for (const A of cases) {
    for (const arith of m.ARITHS) {
      for (const rule of m.RULES) {
        const byRule = m.reduce(A, rule, arith);
        const picks = byRule.choices.map((ch) => ch.chosen);
        const byPicks = m.reduce(A, "first", arith, picks);
        assert.ok(byPicks.complete);
        assert.deepEqual(byPicks.steps.map((s) => m.opLabel(s.op, arith)), byRule.steps.map((s) => m.opLabel(s.op, arith)));
        // Under partial pivoting every chosen row is the largest candidate.
        if (rule === "partial") for (const ch of byRule.choices) assert.equal(ch.chosen, ch.largest);
      }
    }
  }
});

test("in exact arithmetic every sequence of pivot choices reaches the same reduced form", () => {
  // Randomized: pick a random candidate at every pivot, on the fixture's
  // random matrices, and compare with sympy's rref.
  let seed = 7;
  const rand = (n) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % n;
  };
  for (const c of fixture.rref.slice(0, 100)) {
    const A = c.input.map((row) => row.map(Q));
    const picks = [];
    let run = m.reduce(A, "first", "exact", picks);
    while (!run.complete) {
      const ch = run.choices[run.choices.length - 1];
      picks.push(ch.cand[rand(ch.cand.length)]);
      run = m.reduce(A, "first", "exact", picks);
    }
    assert.deepEqual(mat(run.steps[run.steps.length - 1].M), c.rref, c.name);
  }
});

test("a missing pick stops the forward phase at that pivot", () => {
  const A = m.parseRows(m.PRESETS["small-pivot"].rows);
  const run = m.reduce(A, "first", "sig3", [1]);
  assert.equal(run.complete, false);
  assert.equal(run.solution, null);
  assert.equal(run.choices.length, 2);
  assert.equal(run.choices[1].chosen, null);
  assert.deepEqual(run.choices[1].cand, [1, 2]);
  assert.ok(run.steps.every((s) => s.phase !== "backward"));
  // A pick that is not a candidate (row 0 is above the current row) also waits.
  assert.equal(m.reduce(A, "first", "sig3", [0, 0]).complete, false);
});

test("the small-pivot system: the solution and the growth factor for each choice in column 1", () => {
  const A = m.parseRows(m.PRESETS["small-pivot"].rows);
  const first = m.reduce(A, "first", "sig3");
  const partial = m.reduce(A, "partial", "sig3");
  assert.equal(m.growth(first), 500);
  assert.equal(m.growth(partial), 1.5);
  // Growth from the definition: largest |a| of any coefficient entry up to echelon form, over the largest in A.
  for (const run of [first, partial]) {
    const ech = run.steps.findIndex((s) => s.echelon);
    const big = (M) => Math.max(...M.flatMap((row) => row.slice(0, 3).map((a) => Math.abs(Number(a.n) / Number(a.d)))));
    assert.equal(m.growth(run), Math.max(...run.steps.slice(0, ech + 1).map((s) => big(s.M))) / big(A));
  }
  assert.equal(first.choices[0].largest, 1);
  assert.deepEqual(first.choices[0].cand, [0, 1, 2]);
});

test("render: one panel per pivot with a choice, then the two reduced forms, every control disabled", () => {
  const html = r.render({});
  assert.match(html, /data-preset="small-pivot" data-arith="sig3"/);
  assert.ok(!/undefined|NaN/.test(html));
  assert.equal((html.match(/<section class="rr-stage">/g) ?? []).length, 4);
  // Three candidates in column 1, two in column 2; the first of each is pressed.
  assert.equal((html.match(/class="rr-cand"/g) ?? []).length, 5);
  assert.equal((html.match(/aria-pressed="true" aria-label="Pivot/g) ?? []).length, 2);
  assert.equal((html.match(/<button[^>]* disabled>/g) ?? []).length, 5 + 2);
  assert.ok(html.includes("R₂ ← R₂ − 1000R₁"));
  assert.ok(html.includes("growth factor ρ = 500"));
  assert.ok(!/\bid="/.test(html), "no page-global ids");
  const v = r.makeView("small-pivot", "sig3", r.firstPicks("small-pivot", "sig3"));
  assert.equal(r.result(v), "With every entry rounded to 3 significant digits: x = (0, 2, 0). Exact solution: x = (1.001, 0.9993, 0.9997).");
  assert.equal(r.resultTone(v), "bad");
  const p = r.makeView("small-pivot", "sig3", [1, 2]);
  assert.match(r.result(p), /x = \(1, 1, 1\)/);
  assert.equal(r.resultTone(p), "good");
  // Waiting for a choice: the panel for column 2 has live buttons and no reduced forms follow.
  const w = r.makeView("small-pivot", "sig3", [2]);
  const live = r.stages(w, true);
  assert.equal((live.match(/<section class="rr-stage">/g) ?? []).length, 2);
  assert.ok(!/disabled/.test(live));
  assert.match(r.result(w), /^Choose the pivot for x₂/);
  for (const key of m.PRESET_KEYS) assert.ok(!/undefined|NaN/.test(r.render({ preset: key })), key);
  assert.match(r.render({ preset: "free", arith: "exact" }), /In exact arithmetic|Infinitely/);
});

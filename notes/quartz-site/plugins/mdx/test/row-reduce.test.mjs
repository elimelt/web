// Checks the row-reduction stepper against independent references: sympy's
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

test("render: disabled controls, every preset, bounded text", () => {
  for (const key of m.PRESET_KEYS) {
    const html = r.render({ preset: key });
    assert.match(html, /data-preset="/);
    assert.ok(!/undefined|NaN/.test(html), key);
    assert.equal((html.match(/<input /g) || []).length, 12);
    assert.ok((html.match(/ disabled/g) || []).length >= 12 + 4 + 3);
  }
  assert.match(r.render({ preset: "nope" }), /data-preset="free"/);
  // Text the figure reserves height for stays within its lines at phone width.
  const lengths = { note: 0, result: 0, op: 0 };
  const visit = (v) => {
    for (let k = 0; k < v.run.steps.length; k++) {
      lengths.note = Math.max(lengths.note, v.run.steps[k].note.length);
      lengths.result = Math.max(lengths.result, r.result(v.run, k, v.exact).length);
      lengths.op = Math.max(lengths.op, m.opLabel(v.run.steps[k].op, v.arith).length);
    }
  };
  for (const key of m.PRESET_KEYS) for (const rule of m.RULES) for (const arith of m.ARITHS) visit(r.makeView(m.PRESETS[key].rows, rule, arith));
  assert.ok(lengths.note <= 150, `note ${lengths.note}`);
  assert.ok(lengths.result <= 170, `result ${lengths.result}`);
  assert.ok(lengths.op <= 26, `op ${lengths.op}`);
});

test("the result line names the final state", () => {
  const v = r.makeView(m.PRESETS.free.rows, "first", "exact");
  const last = v.run.steps.length - 1;
  assert.equal(r.result(v.run, last, v.exact), "Infinitely many solutions: x = (4, 0, 1) + t(−2, 1, 0), with x₂ = t free.");
  const s = r.makeView(m.PRESETS["small-pivot"].rows, "first", "sig3");
  const t = r.result(s.run, s.run.steps.length - 1, s.exact);
  assert.equal(t, "Unique solution in 3-digit arithmetic: x = (0, 2, 0). Exact arithmetic: x = (1.001, 0.9993, 0.9997).");
  assert.equal(r.resultTone(s.run, s.run.steps.length - 1, s.exact), "bad");
  const p = r.makeView(m.PRESETS["small-pivot"].rows, "partial", "sig3");
  assert.equal(r.resultTone(p.run, p.run.steps.length - 1, p.exact), "good");
});

test("rejected entries get a message that fits the result line", () => {
  for (const t of ["abc", "-1234567", "1.2345", "1/0", "1000/3"]) assert.equal(m.parseEntry(t), null, t);
  const msg = r.invalidMessage(0, 3, 4);
  assert.match(msg, /^Row 1, column b /);
  assert.match(r.invalidMessage(2, 0, 4), /^Row 3, column x₁ /);
  assert.ok(msg.length <= 170, `message ${msg.length}`);
});

test("a second instance can use the short caption", () => {
  const long = r.render({ preset: "free" });
  const short = r.render({ preset: "small-pivot", caption: "short" });
  const cap = (h) => /<figcaption>(.*)<\/figcaption>/.exec(h)[1];
  assert.notEqual(cap(long), cap(short));
  assert.match(cap(short), /0\.001/);
});

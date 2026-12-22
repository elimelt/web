// Checks the fork tree's symbolic execution against brute force: every input
// in the bounded domain is run on the concrete interpreter, and the paths it
// takes must be exactly the tree's feasible leaves, with the same counts; each
// leaf's generated input must drive the concrete run down its own path.
// Programs: the figure's examples and a few hundred random ones.
import assert from "node:assert/strict";
import { test } from "node:test";
import { load } from "./load.mjs";

const L = await load("components/klee-fork-tree/lang.ts");
const S = await load("components/klee-fork-tree/symbolic.ts");
const E = await load("components/klee-fork-tree/examples.ts");
const R = await load("components/klee-fork-tree/render.ts");

const key = (ds) => ds.map(([s, b]) => `${s}${b ? "T" : "F"}`).join(" ");

function brute(prog, bits) {
  const [lo, hi] = L.inputRange(bits);
  const paths = new Map();
  const point = (xs) => {
    const run = L.runConcrete(prog, xs);
    const k = key(run.decisions);
    const p = paths.get(k);
    if (p) p.count++;
    else paths.set(k, { count: 1, outcome: run.outcome.k });
  };
  if (prog.params.length === 1) for (let x = lo; x <= hi; x++) point([x]);
  else for (let x = lo; x <= hi; x++) for (let y = lo; y <= hi; y++) point([x, y]);
  return paths;
}

function check(src, bits) {
  const prog = L.parse(src);
  const res = S.execute(prog, bits);
  assert.equal(res.truncated, false, `${src}\nexplored every path`);
  const paths = brute(prog, bits);
  const leaves = res.leaves;
  const seen = new Set();
  let total = 0;
  for (const leaf of leaves) {
    const k = key(leaf.decisions);
    assert.ok(!seen.has(k), "each leaf is a different path");
    seen.add(k);
    const want = paths.get(k);
    assert.ok(want, `${src}\nleaf path ${k} is reached by some input`);
    assert.equal(leaf.outcome.k, want.outcome, `${src}\noutcome at ${k}`);
    assert.equal(leaf.count, want.count, `${src}\ncount at ${k}`);
    total += leaf.count;
    // The solver's input replays down the same path, to the same outcome.
    const run = L.runConcrete(prog, leaf.model);
    assert.equal(key(run.decisions), k, `${src}\nmodel ${leaf.model} replays its path`);
    if (leaf.outcome.k === "return") assert.equal(run.outcome.v, leaf.outcome.v);
  }
  assert.equal(seen.size, paths.size, `${src}\nevery path some input takes is a leaf`);
  assert.equal(total, res.domain, "leaves partition the input space");
  return res;
}

test("the paper's example: three paths, x = 42 found, 1 in 65,536 random inputs", () => {
  const res = check(E.EXAMPLES.paper.src, 16);
  const bug = res.leaves.find((l) => l.bug);
  assert.deepEqual(bug.model, [42]);
  assert.equal(bug.count, 1);
  assert.equal(res.domain, 65536);
  assert.deepEqual(res.leaves.filter((l) => !l.bug).map((l) => l.model[0]).sort((a, b) => a - b), [0, 11]);
});

test("every example matches brute force (two-input examples at 8 bits, one-input at 16)", () => {
  for (const [name, ex] of Object.entries(E.EXAMPLES)) {
    const prog = L.parse(ex.src);
    check(ex.src, prog.params.length === 1 ? 16 : 8);
    void name;
  }
});

test("two 16-bit inputs: the bug needs one of 2^32 inputs and the solver finds it", () => {
  const res = S.execute(L.parse(E.EXAMPLES.two.src), 16);
  const bug = res.leaves.find((l) => l.bug);
  assert.equal(res.domain, 2 ** 32);
  assert.equal(bug.count, 1);
  assert.deepEqual(bug.model, [42, 7]);
  assert.equal(res.leaves.reduce((s, l) => s + l.count, 0), 2 ** 32);
});

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomProgram(r, two) {
  const vars = two ? ["x", "y"] : ["x"];
  const pick = (a) => a[Math.floor(r() * a.length)];
  const k = () => String(Math.floor(r() * (r() < 0.5 ? 10 : 200)) - (r() < 0.3 ? 50 : 0)).replace(/^-/, "0 - ");
  const atom = () => (r() < 0.7 ? pick(vars) : `(${k()})`);
  const expr = (d) => {
    if (d <= 0 || r() < 0.3) return atom();
    const o = pick(["+", "-", "*", "/", "%", "+", "-", "*"]);
    return `(${expr(d - 1)} ${o} ${expr(d - 1)})`;
  };
  const cond = () => {
    const c = `${expr(2)} ${pick(["==", "!=", "<", "<=", ">", ">="])} ${expr(1)}`;
    return r() < 0.2 ? `${c} ${pick(["&&", "||"])} ${pick(vars)} ${pick(["<", ">", "!="])} ${k()}` : c;
  };
  const stmts = (d) => {
    const out = [];
    const n = 1 + Math.floor(r() * 3);
    for (let i = 0; i < n; i++) {
      const c = r();
      if (c < 0.35 && d > 0) out.push(`if (${cond()}) { ${stmts(d - 1)} } else { ${stmts(d - 1)} }`);
      else if (c < 0.5) out.push(`${pick(vars)} = ${expr(2)};`);
      else if (c < 0.6) out.push(`assert(${cond()});`);
      else if (c < 0.67) out.push(`if (${cond()}) abort();`);
      else if (c < 0.75) out.push(`return ${expr(2)};`);
      else out.push(`${pick(vars)} = ${pick(vars)} + ${k()};`);
    }
    return out.join(" ");
  };
  return `int f(${vars.map((v) => `int ${v}`).join(", ")}) { ${stmts(3)} return ${expr(1)}; }`;
}

test("random one-input programs match brute force over all 2^16 inputs", () => {
  const r = rng(1);
  let tried = 0;
  for (let i = 0; tried < 40; i++) {
    const src = randomProgram(r, false);
    const res = S.execute(L.parse(src), 16);
    if (res.truncated || res.leaves.some((l) => l.count === null)) continue;
    check(src, 16);
    tried++;
  }
});

test("random two-input programs match brute force over all 2^16 input pairs at 8 bits", () => {
  const r = rng(2);
  let tried = 0;
  for (let i = 0; tried < 40; i++) {
    const src = randomProgram(r, true);
    const res = S.execute(L.parse(src), 8);
    if (res.truncated || res.leaves.some((l) => l.count === null)) continue;
    check(src, 8);
    tried++;
  }
});

test("loops: a bounded loop makes paths double per iteration", () => {
  const src = (n) => `int f(int x) { int i = 0; int n = 0; while (i < ${n}) { if (x % 2 == 1) n = n + 1; x = x / 2; i = i + 1; } return n; }`;
  for (const n of [1, 2, 3, 4, 5]) assert.equal(check(src(n), 16).leaves.length, 2 ** n);
});

test("parse errors name the line", () => {
  assert.throws(() => L.parse("int f(int x) {\n  return y;\n}"), (e) => e.line === 2);
  assert.throws(() => L.parse("int f() { return 0; }"));
});

test("render returns the finished figure with controls disabled", () => {
  const html = R.render({});
  assert.match(html, /<figure class="klee-fork-tree"/);
  assert.ok(!/<(button|select|textarea|input)(?![^>]*disabled)[^>]*>/.test(html), "every control starts disabled");
  assert.match(html, /x = 42/);
  assert.match(html, /1 in 65,536/);
  assert.match(R.render({ example: "loop" }), /data-example="loop"/);
});

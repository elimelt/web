// Checks the adder figure. The model's gate counts by type and its depths must
// equal what Yosys reported for the same carry networks (the fixture, from the
// note's experiment), its outputs must equal a + b, and its closed-form
// settle times must equal a separate, clock-stepped ternary (0, 1, X)
// simulation written here. Further tests check the longest path, that the
// worst-case operands sensitize it, and that the drawing's labels fit at
// desktop and phone font sizes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { load } from "./load.mjs";
import { overflow, overlaps, texts, viewBox } from "./svg-text.mjs";

const m = await load("components/adder-paths/model.ts");
const r = await load("components/adder-paths/render.ts");
const fixture = JSON.parse(readFileSync(new URL("./adder-paths.fixture.json", import.meta.url)));
const { mulberry32 } = await load("shared/random.ts");

test("gate counts and depth match Yosys for every network and width", () => {
  assert.equal(fixture.rows.length, 25);
  for (const row of fixture.rows) {
    const ad = m.build(row.arch, row.W);
    assert.deepEqual(
      { AND: ad.counts.AND, OR: ad.counts.OR, XOR: ad.counts.XOR },
      { AND: row.cells.AND ?? 0, OR: row.cells.OR ?? 0, XOR: row.cells.XOR ?? 0 },
      `${row.arch} ${row.W}`,
    );
    assert.equal(ad.maxDepth, row.depth, `${row.arch} ${row.W} depth`);
  }
});

/** Evaluates the netlist directly with bigint-free booleans. */
function evaluate(ad, a, b) {
  const v = [];
  for (let i = 0; i < ad.W; i++) v.push(m.bit(a, i));
  for (let i = 0; i < ad.W; i++) v.push(m.bit(b, i));
  for (const g of ad.gates) {
    const [x, y] = g.in.map((s) => v[s]);
    v.push(g.op === "AND" ? x && y : g.op === "OR" ? x || y : x !== y);
  }
  return ad.sums.reduce((s, sig, i) => (v[sig] ? s | (1n << BigInt(i)) : s), 0n);
}

test("every network adds: exhaustive at 4 bits, random and worst case up to 64", () => {
  for (const arch of m.ARCHS) {
    const ad = m.build(arch, 4);
    for (let a = 0n; a < 16n; a++) for (let b = 0n; b < 16n; b++) assert.equal(evaluate(ad, a, b), a + b);
    for (const W of [8, 16, 32, 64]) {
      const ad = m.build(arch, W);
      const rand = mulberry32(W * 31 + arch.length);
      const cases = [m.worstCase(W), [0n, 0n], [(1n << BigInt(W)) - 1n, (1n << BigInt(W)) - 1n]];
      for (let k = 0; k < 40; k++) cases.push([m.randomBits(W, rand), m.randomBits(W, rand)]);
      for (const [a, b] of cases) {
        assert.equal(evaluate(ad, a, b), a + b, `${arch} ${W}`);
        assert.equal(m.sumOf(ad, m.timing(ad, a, b)), a + b);
      }
    }
  }
});

/** Clock-stepped ternary simulation: every gate starts at X and takes its inputs' values from the previous step. */
function stepped(ad, a, b) {
  const X = 2;
  const W = ad.W;
  const n = 2 * W + ad.gates.length;
  let v = new Array(n).fill(X);
  for (let i = 0; i < W; i++) {
    v[i] = m.bit(a, i) ? 1 : 0;
    v[W + i] = m.bit(b, i) ? 1 : 0;
  }
  const settle = new Array(n).fill(Infinity);
  for (let i = 0; i < 2 * W; i++) settle[i] = 0;
  for (let t = 1; t <= n; t++) {
    const next = [...v];
    ad.gates.forEach((g, k) => {
      const [x, y] = g.in.map((s) => v[s]);
      let o = X;
      if (g.op === "AND") o = x === 0 || y === 0 ? 0 : x === 1 && y === 1 ? 1 : X;
      else if (g.op === "OR") o = x === 1 || y === 1 ? 1 : x === 0 && y === 0 ? 0 : X;
      else o = x === X || y === X ? X : x ^ y;
      const s = 2 * W + k;
      if (v[s] !== X) assert.equal(o, v[s], "a known value never changes");
      next[s] = o;
      if (o !== X && settle[s] === Infinity) settle[s] = t;
    });
    v = next;
    if (!v.includes(X)) break;
  }
  return { value: v.map((x) => x === 1), settle };
}

test("closed-form settle times equal a stepped ternary simulation", () => {
  for (const arch of m.ARCHS) {
    for (const W of [4, 8, 16, 32]) {
      const ad = m.build(arch, W);
      const rand = mulberry32(7 + W);
      const cases = [m.worstCase(W)];
      for (let k = 0; k < 12; k++) cases.push([m.randomBits(W, rand), m.randomBits(W, rand)]);
      for (const [a, b] of cases) {
        const t = m.timing(ad, a, b);
        const ref = stepped(ad, a, b);
        assert.deepEqual(t.settle, ref.settle, `${arch} ${W}`);
        assert.deepEqual(t.value, ref.value);
        assert.ok(t.done <= ad.maxDepth);
      }
    }
  }
});

test("the worst-case operands take the full depth; the longest path is connected", () => {
  for (const arch of m.ARCHS) {
    for (const W of [4, 8, 16, 32, 64]) {
      const ad = m.build(arch, W);
      const [a, b] = m.worstCase(W);
      // The button's operands reach the full depth in the three drawn networks;
      // Han–Carlson's longest path needs other operands.
      if (m.SHOWN.includes(arch)) assert.equal(m.timing(ad, a, b).done, ad.maxDepth, `${arch} ${W}`);
      const c = ad.critical;
      assert.equal(ad.nodes[c[0]].kind, "pg");
      assert.equal(ad.nodes[c[c.length - 1]].kind, "sum");
      for (let i = 1; i < c.length; i++) assert.ok(ad.nodes[c[i]].from.includes(c[i - 1]), `${arch} ${W} edge ${i}`);
      // An independent longest path over the gates, by memoized search.
      const memo = new Map();
      const longest = (s) => {
        if (s < 2 * W) return 0;
        if (!memo.has(s)) memo.set(s, 1 + Math.max(...ad.gates[s - 2 * W].in.map(longest)));
        return memo.get(s);
      };
      assert.equal(Math.max(...ad.sums.map(longest)), ad.maxDepth);
    }
  }
});

test("at 8 bits, no operands settle later than the worst-case button's (exhaustive)", () => {
  for (const arch of m.SHOWN) {
    const ad = m.build(arch, 8);
    let worst = 0;
    for (let a = 0n; a < 256n; a++) for (let b = 0n; b < 256n; b++) worst = Math.max(worst, m.timing(ad, a, b).done);
    assert.equal(worst, ad.maxDepth, arch);
  }
});

test("ripple depth is 2W − 1 and Kogge–Stone depth is 2 log2 W + 1", () => {
  for (const W of [4, 8, 16, 32, 64]) {
    assert.equal(m.build("ripple", W).maxDepth, 2 * W - 1);
    assert.equal(m.build("kogge-stone", W).maxDepth, 2 * Math.log2(W) + 1);
  }
});

test("labels fit at desktop and phone sizes", () => {
  for (const W of m.WIDTHS) {
    for (const arch of m.SHOWN) {
      const ad = m.build(arch, W);
      const [a, b] = m.worstCase(W);
      const svg = r.diagram(ad, m.timing(ad, a, b), 0);
      for (const size of [11, 20]) {
        const boxes = texts(svg, { "ap-tick": size, "ap-bit": size, "ap-axis": size });
        assert.deepEqual(overflow(boxes, viewBox(svg)), [], `${arch} ${W} at ${size}`);
        assert.deepEqual(overlaps(boxes, 1), [], `${arch} ${W} at ${size}`);
      }
    }
  }
});

test("render: disabled controls, no element ids, figure matches the preset", () => {
  const html = r.render({ arch: "kogge-stone", width: 16 });
  assert.match(html, /<figure class="ap" data-arch="kogge-stone" data-width="16">/);
  assert.ok(!/\sid="/.test(html), "no ids, so two copies on a page cannot collide");
  for (const control of html.match(/<(button|input)\b[^>]*>/g)) assert.match(control, /disabled/);
  assert.match(r.render({}), /data-arch="ripple" data-width="8"/);
  assert.match(r.render({ arch: "bogus", width: 7 }), /data-arch="ripple" data-width="8"/);
});

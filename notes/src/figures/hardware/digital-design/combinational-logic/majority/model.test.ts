import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gate, transistors, type Point } from "#lib/gates.ts";
import { layout, mirror, MID } from "./drawing.ts";
import { conduct, inputsOf, levels, majority, MIRROR, NETLISTS, output, price, rowOf, STEPS, term, type GateStep } from "./model.ts";

const rows = [0, 1, 2, 3, 4, 5, 6, 7];

test("all five circuits compute the table", () => {
  assert.equal(rows.map((r) => majority(inputsOf(r))).join(""), "00010111");
  for (const s of STEPS) for (const r of rows) assert.equal(output(s, inputsOf(r)), majority(inputsOf(r)), `${s} on row ${r}`);
  for (const r of rows) assert.equal(rowOf(inputsOf(r)), r);
});

test("their prices and depths", () => {
  assert.deepEqual(STEPS.map(price), [48, 26, 18, 14, 12]);
  assert.deepEqual(STEPS.slice(0, 4).map((s) => levels(NETLISTS[s as GateStep])), [3, 2, 2, 2]);
  assert.deepEqual([transistors("not"), transistors("nand"), transistors("and"), transistors("or", 4), transistors("xor")], [2, 4, 6, 10, 12]);
});

test("the terms are the canonical products and sums", () => {
  const value = (t: string, r: number) => {
    const v = inputsOf(r) as unknown as Record<string, number>;
    const lits = [...t.matchAll(/([ABC])(′?)/g)].map((m) => (m[2] ? 1 - v[m[1]] : v[m[1]]));
    return t.includes("+") ? Math.max(...lits) : Math.min(...lits);
  };
  for (const a of rows) for (const b of rows) assert.equal(value(term(a), b), a === b ? majority(inputsOf(a)) : 1 - majority(inputsOf(a)));
});

test("the transistors agree with Icarus Verilog's switch-level simulation", () => {
  const dir = new URL("../../../../../../content/hardware/digital-design/combinational-logic-experiments/", import.meta.url);
  const lines = readFileSync(new URL("mirror.txt", dir), "utf8").trim().split("\n").slice(1).map((l) => l.trim().split(/\s+/));
  assert.equal(lines.length, 8);
  for (const [abc, no, m, x, u] of lines) {
    const s = conduct(MIRROR, inputsOf(parseInt(abc, 2)));
    assert.deepEqual([s.node.no, s.node.M].map(String), [no, m]);
    assert.deepEqual([s.node.x ?? "z", s.node.u ?? "z"].map(String), [x, u]);
  }
});

test("turning over all three inputs turns the transistor picture over", () => {
  const d = mirror();
  const key = (p: Point) => p.join();
  const over = d.mos.map((m) => d.mos.findIndex((q) => q.at[0] === m.at[0] && q.at[1] === 2 * MID - m.at[1]));
  over.forEach((j, i) => {
    assert.notEqual(j, -1, key(d.mos[i].at));
    assert.equal(d.mos[i].mos.gate, d.mos[j].mos.gate);
    assert.notEqual(d.mos[i].mos.type, d.mos[j].mos.type);
  });
  for (const r of rows) {
    const [a, b] = [conduct(MIRROR, inputsOf(r)), conduct(MIRROR, inputsOf(7 - r))];
    over.forEach((j, i) => assert.equal(a.on[i], b.on[j]));
    assert.notEqual(a.node.M, b.node.M);
  }
});

test("every gate is wired, in the drawing, to the nets it reads and drives", () => {
  const on = ([x, y]: Point, pts: Point[]) =>
    pts.slice(1).some((q, i) => {
      const p = pts[i];
      const inX = x >= Math.min(p[0], q[0]) - 0.11 && x <= Math.max(p[0], q[0]) + 0.11;
      const inY = y >= Math.min(p[1], q[1]) - 0.11 && y <= Math.max(p[1], q[1]) + 0.11;
      return inX && inY;
    });
  for (const [step, last] of [["minterms"], ["pairs"], ["nand", "bubbled"], ["nand", "nand"], ["factored"]] as [GateStep, "nand" | "bubbled"][]) {
    const d = layout(step, last);
    assert.deepEqual(
      d.gates.map((g) => [g.reads, g.drives]),
      NETLISTS[step].map((c) => [c.in, c.out]),
    );
    const touching = (p: Point) => [...new Set(d.wires.filter((w) => on(p, w.points)).map((w) => w.net))];
    for (const g of d.gates) {
      g.drawn.in.forEach((p, k) => assert.deepEqual(touching(p), [g.reads[k]], `${step}: ${g.drives} input ${k}`));
      assert.deepEqual(touching(g.drawn.out), [g.drives]);
    }
    assert.deepEqual(touching(d.lamp), ["M"]);
    for (const o of d.dots) assert.deepEqual(touching(o.at), [o.net]);
    // Two nets may cross, never run along each other.
    for (const v of d.wires) for (const w of d.wires) if (v.net !== w.net) for (const p of v.points) assert.ok(!on(p, w.points), `${step}: ${v.net} ends or bends on ${w.net} at ${p}`);
  }
});

test("the transistor drawing joins the nodes its netlist joins", () => {
  const d = mirror();
  for (const { mos, at } of d.mos) {
    const node = (y: number) => d.wires.filter((w) => w.points.some((p) => p[0] === at[0] && p[1] === y)).map((w) => w.node);
    assert.deepEqual([...node(at[1] - 14), ...node(at[1] + 14)].sort(), [...mos.ends].sort(), `${mos.type} ${mos.gate}`);
  }
});

test("a gate turned down has its pins turned with it", () => {
  const g = gate({ kind: "not", x: 10, y: 20, turn: 90 });
  assert.deepEqual([g.in[0], g.out], [[10, 20], [10, 49]]);
});

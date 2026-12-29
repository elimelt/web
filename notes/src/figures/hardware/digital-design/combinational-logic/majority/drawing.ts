// Where everything goes: each circuit as placed gates and wires. A wire knows
// its net, so the test can check that it starts and ends on pins of that net.

import { gate, type Gate, type Point } from "#lib/gates.ts";
import { INPUTS, MIRROR, type GateStep, type Input, type Mos } from "./model.ts";

export interface Wire {
  net: string;
  points: Point[];
}
export interface Drawing {
  width: number;
  height: number;
  gates: { drawn: Gate; reads: string[]; drives: string }[];
  extra: string;
  wires: Wire[];
  dots: { net: string; at: Point }[];
  /** Middle of each input's switch, and of the output lamp. */
  inputs: Record<Input, Point>;
  lamp: Point;
}

const WIDTH = 390;
const RAIL_TOP = 26;

/** Joins two points with a horizontal, a vertical at x, and a horizontal. */
const via = (a: Point, x: number, b: Point): Point[] => (a[1] === b[1] ? [a, b] : [a, [x, a[1]], [x, b[1]], b]);

function rails(at: Record<string, number>, taps: { net: string; y: number }[], tops: Record<string, number>) {
  const wires: Wire[] = [];
  const dots: Drawing["dots"] = [];
  for (const [net, x] of Object.entries(at)) {
    const ys = taps.filter((t) => t.net === net).map((t) => t.y);
    if (!ys.length) continue;
    const last = Math.max(...ys);
    wires.push({ net, points: [[x, tops[net] ?? RAIL_TOP], [x, last]] });
    for (const y of ys) if (y !== last) dots.push({ net, at: [x, y] });
  }
  return { wires, dots };
}

function minterms(): Drawing {
  const at: Record<string, number> = { A: 20, "A'": 46, B: 84, "B'": 110, C: 148, "C'": 174 };
  const gates: Drawing["gates"] = [];
  const wires: Wire[] = [];
  const dots: Drawing["dots"] = [];
  const tops: Record<string, number> = {};
  for (const n of INPUTS) {
    const inv = gate({ kind: "not", x: at[`${n}'`], y: 50, turn: 90, label: "2" });
    gates.push({ drawn: inv, reads: [n], drives: `${n}'` });
    wires.push({ net: n, points: [[at[n], 38], [at[`${n}'`], 38], inv.in[0]] });
    dots.push({ net: n, at: [at[n], 38] });
    tops[`${n}'`] = inv.out[1];
  }
  const rows: [string, string[]][] = [["m3", ["A'", "B", "C"]], ["m5", ["A", "B'", "C"]], ["m6", ["A", "B", "C'"]], ["m7", ["A", "B", "C"]]];
  const or = gate({ kind: "or", x: 296, y: 182, n: 4, label: "10" });
  const taps: { net: string; y: number }[] = [];
  rows.forEach(([out, reads], i) => {
    const and = gate({ kind: "and", x: 206, y: 110 + 48 * i, n: 3, label: "8" });
    gates.push({ drawn: and, reads, drives: out });
    reads.forEach((net, k) => {
      const y = and.in[k][1];
      taps.push({ net, y });
      wires.push({ net, points: [[at[net], y], and.in[k]] });
    });
    wires.push({ net: out, points: via(and.out, i === 0 || i === 3 ? 278 : 264, or.in[i]) });
  });
  gates.push({ drawn: or, reads: rows.map((r) => r[0]), drives: "M" });
  const lamp: Point = [366, 182];
  wires.push({ net: "M", points: [or.out, lamp] });
  const r = rails(at, taps, tops);
  return { width: WIDTH, height: 280, gates, extra: "", wires: [...r.wires, ...wires], dots: [...dots, ...r.dots], inputs: { A: [20, 13], B: [84, 13], C: [148, 13] }, lamp };
}

const AT: Record<string, number> = { A: 20, B: 64, C: 108 };
const SWITCHES: Drawing["inputs"] = { A: [20, 13], B: [64, 13], C: [108, 13] };

/** Three pairs and a gate that joins them: AND-OR, or NAND-NAND in either shape. */
function threePairs(kind: "and" | "nand", last: "or" | "bubbled" | "nand"): Drawing {
  const gates: Drawing["gates"] = [];
  const wires: Wire[] = [];
  const taps: { net: string; y: number }[] = [];
  const rows: [string, [string, string]][] = [["ab", ["A", "B"]], ["ac", ["A", "C"]], ["bc", ["B", "C"]]];
  const join = gate({ kind: last === "nand" ? "nand" : "or", bubbledInputs: last === "bubbled", x: 272, y: 108, n: 3, pitch: 13, label: last === "or" ? "8" : "6" });
  rows.forEach(([out, reads], i) => {
    const g = gate({ kind, x: 160, y: 58 + 50 * i, label: kind === "and" ? "6" : "4" });
    gates.push({ drawn: g, reads, drives: out });
    reads.forEach((net, k) => {
      const y = g.in[k][1];
      taps.push({ net, y });
      wires.push({ net, points: [[AT[net], y], g.in[k]] });
    });
    wires.push({ net: out, points: via(g.out, 236, join.in[i]) });
  });
  gates.push({ drawn: join, reads: rows.map((r) => r[0]), drives: "M" });
  const lamp: Point = [366, 108];
  wires.push({ net: "M", points: [join.out, lamp] });
  const r = rails(AT, taps, {});
  return { width: WIDTH, height: 184, gates, extra: "", wires: [...r.wires, ...wires], dots: r.dots, inputs: SWITCHES, lamp };
}

function factored(): Drawing {
  const nand = gate({ kind: "nand", x: 172, y: 60, label: "4" });
  // One gate: an OR shape set against a NAND shape, with one price.
  const lower = gate({ kind: "nand", x: 172, y: 124, w: 34, label: "6" });
  const upper = gate({ kind: "or", x: 142, y: lower.in[0][1], w: 30, h: 26, pitch: 12 });
  const oai: Gate = { svg: upper.svg + lower.svg, in: [upper.in[0], upper.in[1], lower.in[1]], out: lower.out };
  const join = gate({ kind: "or", bubbledInputs: true, x: 272, y: 92, label: "4" });
  const gates: Drawing["gates"] = [
    { drawn: nand, reads: ["A", "C"], drives: "ac" },
    { drawn: oai, reads: ["A", "C", "B"], drives: "rest" },
    { drawn: join, reads: ["ac", "rest"], drives: "M" },
  ];
  const wires: Wire[] = [];
  const taps: { net: string; y: number }[] = [];
  for (const g of gates.slice(0, 2)) {
    g.reads.forEach((net, k) => {
      // B comes in below the OR shape.
      const y = g.drawn === oai && k === 2 ? 142 : g.drawn.in[k][1];
      taps.push({ net, y });
      const end = g.drawn.in[k];
      wires.push({ net, points: y === end[1] ? [[AT[net], y], end] : [[AT[net], y], [164, y], [164, end[1]], end] });
    });
  }
  wires.push({ net: "ac", points: via(nand.out, 240, join.in[0]) }, { net: "rest", points: via(oai.out, 240, join.in[1]) });
  const lamp: Point = [366, 92];
  wires.push({ net: "M", points: [join.out, lamp] });
  const r = rails(AT, taps, {});
  return { width: WIDTH, height: 158, gates, extra: "", wires: [...r.wires, ...wires], dots: r.dots, inputs: SWITCHES, lamp };
}

export function layout(step: GateStep, last: "bubbled" | "nand" = "bubbled"): Drawing {
  if (step === "minterms") return minterms();
  if (step === "pairs") return threePairs("and", "or");
  if (step === "nand") return threePairs("nand", last);
  return factored();
}

/** The transistor drawing. Its upper half is its lower half, turned over. */
export interface MosDrawing {
  width: number;
  height: number;
  mos: { mos: Mos; at: Point }[];
  wires: { node: string; points: Point[] }[];
  dots: { node: string; at: Point }[];
  inputs: Record<Input, Point>;
  lamp: Point;
}

export const MID = 152;
export const HALF = 14;

export function mirror(): MosDrawing {
  const flip = (p: Point): Point => [p[0], 2 * MID - p[1]];
  const near = MID + 36;
  const far = MID + 86;
  const rail = MID + 108;
  const mid = (near + far) / 2;
  const X = { pair: 74, one: 156, two: 212, c: 184, inv: 304 };
  // The lower half, from the output node down to 0.
  const place: Point[] = [[X.pair, near], [X.pair, far], [X.c, near], [X.one, far], [X.two, far]];
  const lower: { node: string; points: Point[] }[] = [
    { node: "no", points: [[X.pair, MID], [X.pair, near - HALF]] },
    { node: "x", points: [[X.pair, near + HALF], [X.pair, far - HALF]] },
    { node: "0", points: [[X.pair, far + HALF], [X.pair, rail]] },
    { node: "no", points: [[X.c, MID], [X.c, near - HALF]] },
    { node: "y", points: [[X.c, near + HALF], [X.c, mid]] },
    { node: "y", points: [[X.one, far - HALF], [X.one, mid], [X.two, mid], [X.two, far - HALF]] },
    { node: "0", points: [[X.one, far + HALF], [X.one, rail]] },
    { node: "0", points: [[X.two, far + HALF], [X.two, rail]] },
    { node: "0", points: [[X.inv, near + HALF], [X.inv, rail]] },
    { node: "M", points: [[X.inv, MID], [X.inv, near - HALF]] },
    { node: "0", points: [[30, rail], [330, rail]] },
  ];
  const upName: Record<string, string> = { "0": "1", x: "u", y: "v" };
  const upper = lower.map((w) => ({ node: upName[w.node] ?? w.node, points: w.points.map(flip) }));
  // MIRROR lists pMOS first: far pair, near pair, far two, near B.
  const p = [place[1], place[0], place[3], place[4], place[2]].map(flip);
  const at = [...p, place[0], place[1], place[2], place[3], place[4], flip([X.inv, near]), [X.inv, near] as Point];
  const inv = X.inv - 24;
  return {
    width: WIDTH,
    height: 2 * MID,
    mos: MIRROR.map((m, i) => ({ mos: m, at: at[i] })),
    wires: [
      ...upper,
      ...lower,
      { node: "no", points: [[X.pair, MID], [inv, MID]] },
      { node: "no", points: [[X.inv - 18, 2 * MID - near], [inv, 2 * MID - near], [inv, near], [X.inv - 18, near]] },
      { node: "M", points: [[X.inv, MID], [366, MID]] },
    ],
    dots: [
      { node: "no", at: [X.c, MID] },
      { node: "no", at: [inv, MID] },
      { node: "M", at: [X.inv, MID] },
      { node: "y", at: [X.c, mid] },
      { node: "v", at: flip([X.c, mid]) },
    ],
    inputs: { A: [20, 13], B: [64, 13], C: [108, 13] },
    lamp: [366, MID],
  };
}

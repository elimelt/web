// Two small networks whose dots can be dragged anywhere. The resistance is
// solved from what is joined to what; where the dots lie never enters it. No DOM.

import { solve, type Part, type Point } from "#lib/schematic.ts";

export interface Dot { id: string; node: string }
export interface Net {
  dots: Dot[];
  resistors: { id: string; a: string; b: string; ohms: number }[];
  /** Plain wires between two dots of one node, and the side they pass on when something is in the way. */
  wires: { a: string; b: string; side: 1 | -1 }[];
  /** The two dots that the ohmmeter's leads are clipped to. */
  leads: [string, string];
}
export type NetName = "chain" | "bridge";

export const NETS: Record<NetName, Net> = {
  chain: {
    dots: [{ id: "n1", node: "A" }, { id: "n2", node: "B" }, { id: "n3", node: "A" }, { id: "n4", node: "B" }],
    resistors: [{ id: "r1", a: "n1", b: "n2", ohms: 100 }, { id: "r2", a: "n2", b: "n3", ohms: 300 }, { id: "r3", a: "n3", b: "n4", ohms: 150 }],
    wires: [{ a: "n1", b: "n3", side: 1 }, { a: "n2", b: "n4", side: -1 }],
    leads: ["n1", "n4"],
  },
  // Lecture 4 solves this one with 12 V across it.
  bridge: {
    dots: [{ id: "A", node: "A" }, { id: "p", node: "p" }, { id: "q", node: "q" }, { id: "B", node: "B" }],
    resistors: [
      { id: "r1", a: "A", b: "p", ohms: 100 },
      { id: "r2", a: "p", b: "B", ohms: 300 },
      { id: "r3", a: "A", b: "q", ohms: 300 },
      { id: "r4", a: "q", b: "B", ohms: 100 },
      { id: "r5", a: "p", b: "q", ohms: 150 },
    ],
    wires: [],
    leads: ["A", "B"],
  },
};

export type Layout = Record<string, Point>;
export const LAYOUTS: Record<NetName, Record<string, Layout>> = {
  chain: {
    row: { n1: [50, 104], n2: [137, 104], n3: [223, 104], n4: [310, 104] },
    rails: { n1: [74, 38], n2: [286, 38], n3: [74, 168], n4: [286, 168] },
    merged: { n1: [80, 104], n2: [280, 104], n3: [80, 104], n4: [280, 104] },
    short: { n1: [66, 60], n2: [180, 126], n3: [180, 126], n4: [294, 60] },
  },
  bridge: {
    diamond: { A: [50, 104], p: [180, 34], q: [180, 174], B: [310, 104] },
    joined: { A: [50, 104], p: [180, 104], q: [180, 104], B: [310, 104] },
  },
};
export const FIRST: Record<NetName, string> = { chain: "row", bridge: "diamond" };
/** Where a dot may go. */
export const AREA = { left: 24, right: 336, top: 22, bottom: 188 };
export const keep = ([x, y]: Point): Point => [Math.min(AREA.right, Math.max(AREA.left, x)), Math.min(AREA.bottom, Math.max(AREA.top, y))];

const same = (a: Point, b: Point): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5;

/** The dot let go: if it lies on another one, it goes exactly there, and the two are joined. */
export function drop(layout: Layout, id: string, reach = 16): Layout {
  let to = layout[id];
  let least = reach;
  for (const [other, at] of Object.entries(layout)) {
    const d = Math.hypot(at[0] - layout[id][0], at[1] - layout[id][1]);
    if (other !== id && d <= least) [least, to] = [d, at];
  }
  return { ...layout, [id]: to };
}

/** For every dot, the node it belongs to once dots that lie on each other are joined. */
export function nodes(net: Net, layout: Layout): Record<string, string> {
  const name: Record<string, string> = Object.fromEntries(net.dots.map((d) => [d.id, d.node]));
  for (const a of net.dots)
    for (const b of net.dots)
      if (name[a.id] !== name[b.id] && same(layout[a.id], layout[b.id])) {
        const [keepName, lose] = [name[a.id], name[b.id]];
        for (const id of Object.keys(name)) if (name[id] === lose) name[id] = keepName;
      }
  return name;
}

/** What the ohmmeter reads: it pushes one amp through and reads the volts. */
export function ohms(net: Net, layout: Layout): number {
  const name = nodes(net, layout);
  const [a, b] = net.leads.map((id) => name[id]);
  if (a === b) return 0;
  const parts: Part[] = net.resistors.map((r) => ({ id: r.id, kind: "R", a: name[r.a], b: name[r.b], value: r.ohms }));
  return solve([...parts, { id: "meter", kind: "I", a: b, b: a, value: 1 }], b).at(a);
}

/** Whether the dots that lie on each other change the circuit. */
export function joins(net: Net, layout: Layout): "none" | "same" | "different" {
  const name = nodes(net, layout);
  if (net.dots.some((d) => name[d.id] !== d.node)) return "different";
  return net.dots.some((a) => net.dots.some((b) => a.id < b.id && same(layout[a.id], layout[b.id]))) ? "same" : "none";
}

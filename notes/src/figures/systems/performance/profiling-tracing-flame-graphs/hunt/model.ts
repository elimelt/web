// One recorded profile as a flame graph. The data is the call tree of recording
// 1 at 1000 Hz, with the samples that ended at each node (experiments/case.py).

import data from "../../../../../../content/systems/performance/profiling-tracing-flame-graphs-experiments/case.json" with { type: "json" };

export interface Box {
  /** The node's id in profiles.json. */
  id: number;
  parent: number;
  /** Index of its function. */
  fn: number;
  /** Rows above the bottom of the picture. */
  row: number;
  /** Samples left of the box, in it, and in it but in nothing it called. */
  left: number;
  samples: number;
  own: number;
}

export interface Fn {
  name: string;
  place: string;
  own: number;
  /** Samples with the function anywhere on the stack. */
  inclusive: number;
  /** 1 for the function with the most own time. */
  rank: number;
}

const frames = data.frames as [string, string][];
const nodes = data.nodes as [number, number, number, number][];

/** Every box, parents first, siblings in the order of their names. */
export const BOXES: Box[] = (() => {
  const by = new Map<number, Box>();
  const all = nodes.map(([id, parent, fn, own]) => {
    const b: Box = { id, parent, fn, own, samples: own, row: (by.get(parent)?.row ?? -1) + 1, left: 0 };
    by.set(id, b);
    return b;
  });
  for (let i = all.length - 1; i >= 0; i--) {
    const up = by.get(all[i].parent);
    if (up) up.samples += all[i].samples;
  }
  const key = (b: Box) => frames[b.fn].join("\0");
  const next = new Map<number, number>();
  const place = (b: Box) => {
    b.left = next.get(b.parent) ?? by.get(b.parent)?.left ?? 0;
    next.set(b.parent, b.left + b.samples);
  };
  const children = new Map<number, Box[]>();
  for (const b of all) children.set(b.parent, [...(children.get(b.parent) ?? []), b]);
  const out: Box[] = [];
  const walk = (parent: number) => {
    for (const b of (children.get(parent) ?? []).sort((x, y) => (key(x) < key(y) ? -1 : 1))) {
      place(b);
      out.push(b);
      walk(b.id);
    }
  };
  walk(0);
  return out;
})();

export const SAMPLES = nodes.reduce((sum, n) => sum + n[3], 0);

/** Samples whose stack holds at least one function that `hit` accepts, each counted once. */
export function covered(hit: (fn: number) => boolean): number {
  const inside = new Set<number>();
  let sum = 0;
  for (const b of BOXES) {
    if (inside.has(b.parent)) inside.add(b.id);
    else if (hit(b.fn)) {
      inside.add(b.id);
      sum += b.samples;
    }
  }
  return sum;
}

export const FUNCTIONS: Fn[] = (() => {
  const own = frames.map(() => 0);
  for (const b of BOXES) own[b.fn] += b.own;
  return frames.map(([name, place], i) => ({
    name,
    place,
    own: own[i],
    inclusive: covered((f) => f === i),
    rank: 1 + own.filter((o) => o > own[i]).length,
  }));
})();

/** Functions caught running at least once. (19 samples came back with an empty stack.) */
export const CAUGHT = FUNCTIONS.filter((f) => f.own && f.name).length;

export const find = (query: string): Set<number> => {
  const q = query.trim().toLowerCase();
  return new Set(q ? FUNCTIONS.flatMap((f, i) => (f.name.toLowerCase().includes(q) ? [i] : [])) : []);
};

/** How many times as fast the program runs if this share of its time costs nothing. */
export const ceiling = (share: number): number => 1 / (1 - share);

/** Narrower boxes are left out of the picture. */
export const NARROWEST = 0.005;
export const DRAWN = BOXES.filter((b) => b.samples / SAMPLES >= NARROWEST);
export const ROWS = 1 + Math.max(...DRAWN.map((b) => b.row));

/** The box an arrow key leads to, or the same one. */
export function step(from: Box, key: string): Box {
  if (key === "ArrowDown") return DRAWN.find((b) => b.id === from.parent) ?? from;
  if (key === "ArrowUp") {
    return DRAWN.filter((b) => b.parent === from.id).sort((a, b) => b.samples - a.samples)[0] ?? from;
  }
  const row = DRAWN.filter((b) => b.row === from.row).sort((a, b) => a.left - b.left);
  const i = row.indexOf(from) + (key === "ArrowRight" ? 1 : key === "ArrowLeft" ? -1 : 0);
  return row[i] ?? from;
}

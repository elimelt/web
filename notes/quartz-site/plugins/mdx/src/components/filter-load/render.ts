// Markup for the construction-threshold figure, a static figure: one panel per
// layout. Each panel plots the fraction of 24 builds that succeed at every
// load from 0.60 to 1.00 for tables of 256, 4,096 and 65,536 slots, so the
// transition can be seen to sharpen as the table grows, and below it draws one
// failing build in 256 slots with the cells of its failure marked. The success
// counts come from data.ts, which test/filter-load.gen.mjs writes with
// measure() from model.ts and the tests check against fresh runs; the small
// builds are run here.

import { esc, num } from "../../shared/format";
import { OK } from "./data";
import { build, FIGURE_SEED, FIGURE_SIZES, keysAt, KINDS, LOADS, TRIALS, trialSeed, type Kind, type Run } from "./model";

/** Slots in the table drawn cell by cell. */
export const SMALL = 256;

const W = 300;
const info = (k: Kind) => KINDS.find((x) => x.id === k)!;
const fmt = (v: number) => v.toLocaleString("en-US");

/** Short panel titles. */
export const TITLES: Record<Kind, string> = {
  cuckoo2: "Cuckoo, 2 slots per bucket",
  cuckoo4: "Cuckoo, 4 slots per bucket",
  xor: "Xor",
  fuse: "Binary fuse",
  ribbon32: "Ribbon, width 32",
  ribbon64: "Ribbon, width 64",
};

/** One series class per table size, smallest first. */
const SERIES = ["fl-s0", "fl-s1", "fl-s2"];

const CH = { left: 54, right: 14, top: 36, h: 120, bottom: 30 };

export function chart(kind: Kind, ok: Record<number, number[]> = OK[kind]): string[] {
  const pw = W - CH.left - CH.right;
  const x0 = LOADS[0];
  const x1 = LOADS[LOADS.length - 1];
  const x = (a: number) => CH.left + ((a - x0) / (x1 - x0)) * pw;
  const y = (p: number) => CH.top + (1 - p) * CH.h;
  const parts: string[] = [];
  for (const p of [0, 0.5, 1]) {
    parts.push(`<line class="fl-grid" x1="${CH.left}" x2="${W - CH.right}" y1="${y(p).toFixed(1)}" y2="${y(p).toFixed(1)}"/>`);
    // 0% is left to the grid line, clear of the load axis's first label
    if (p > 0) parts.push(`<text class="fl-tick" x="${CH.left - 4}" y="${(y(p) + 4).toFixed(1)}" text-anchor="end">${num(p * 100, 0)}%</text>`);
  }
  for (const a of [0.6, 0.7, 0.8, 0.9, 1]) {
    parts.push(`<text class="fl-tick" x="${x(a).toFixed(1)}" y="${CH.top + CH.h + 17}" text-anchor="middle">${num(a, 1)}</text>`);
  }
  const th = info(kind).threshold;
  if (th !== null) {
    parts.push(`<line class="fl-th" x1="${x(th).toFixed(1)}" x2="${x(th).toFixed(1)}" y1="${CH.top - 4}" y2="${CH.top + CH.h}"/>`);
    // Left of a line near the right edge, where the curves are still at 100%,
    // so the label goes low; right of any other line, where they have fallen,
    // so it goes high.
    const left = th > 0.9;
    parts.push(`<text class="fl-thlabel" x="${(x(th) + (left ? -4 : 4)).toFixed(1)}" y="${left ? CH.top + CH.h - 6 : CH.top + 12}" text-anchor="${left ? "end" : "start"}">${num(th, 3)}</text>`);
  }
  FIGURE_SIZES.forEach((S, si) => {
    const d = ok[S].map((c, li) => `${li ? "L" : "M"}${x(LOADS[li]).toFixed(1)},${y(c / TRIALS).toFixed(1)}`).join("");
    parts.push(`<path class="fl-line ${SERIES[si]}" d="${d}"><title>${fmt(S)} slots</title></path>`);
  });
  return parts;
}

/** The first failing build in SMALL slots at the lowest load where fewer than half of the 24 builds succeed. */
export function failingBuild(kind: Kind, ok: number[] = OK[kind][SMALL]): { run: Run; li: number } {
  const li = ok.findIndex((c) => c * 2 < TRIALS);
  for (let t = 0; t < TRIALS; t++) {
    const run = build(kind, SMALL, keysAt(SMALL, LOADS[li]), trialSeed(FIGURE_SEED, li, t));
    if (!run.ok) return { run, li };
  }
  throw new Error(`${kind}: no failing build at load ${LOADS[li]}`);
}

/** What failed, in a few words. */
export function failText(run: Run): string {
  if (run.kind.startsWith("cuckoo")) return `key ${fmt(run.placed + 1)} found no free slot`;
  if (run.kind === "xor" || run.kind === "fuse") return `${fmt(run.stat)} keys left in the 2-core`;
  return `key ${fmt(run.stat + 1)} reduced to a zero row`;
}

const MAP_C = 8;
const MAP_TOP = CH.top + CH.h + CH.bottom + 36;

/** The small table, 32 cells per row. */
export function grid(run: Run): string[] {
  const cols = 32;
  const rows = run.S / cols;
  const c = MAP_C;
  const L = { left: Math.round((W - cols * c) / 2), top: MAP_TOP };
  const parts: string[] = [];
  parts.push(`<rect class="fl-bg" x="${L.left.toFixed(1)}" y="${L.top}" width="${(cols * c).toFixed(1)}" height="${(rows * c).toFixed(1)}"/>`);
  // one path per cell state, a square per cell inset by 1
  for (const [state, cls] of [[1, "fl-used"], [2, "fl-bad"]] as const) {
    const d: string[] = [];
    for (let i = 0; i < run.S; i++) {
      if (run.cells[i] === state) d.push(`M${L.left + (i % cols) * c + 1} ${L.top + Math.floor(i / cols) * c + 1}h${c - 2}v${c - 2}h${2 - c}z`);
    }
    if (d.length) parts.push(`<path class="${cls}" d="${d.join("")}"/>`);
  }
  // group boundaries: buckets (cuckoo), blocks or segments (xor, fuse); ribbon has none
  if (!run.kind.startsWith("ribbon")) {
    const d: string[] = [];
    for (let g = run.group; g < run.S; g += run.group) {
      const xx = L.left + (g % cols) * c;
      const yy = L.top + Math.floor(g / cols) * c;
      if (g % cols === 0) {
        if (!run.kind.startsWith("cuckoo")) d.push(`M${L.left} ${yy}h${cols * c}`);
      } else d.push(`M${xx} ${yy + 1}v${c - 2}`);
    }
    parts.push(`<path class="fl-groupline${run.kind.startsWith("cuckoo") ? " fl-bucket" : ""}" d="${d.join("")}"/>`);
  }
  for (const s of run.kind.startsWith("ribbon") ? run.fail : []) {
    parts.push(`<rect class="fl-band" x="${L.left + (s % cols) * c + 0.5}" y="${L.top + Math.floor(s / cols) * c + 0.5}" width="${c - 1}" height="${c - 1}"/>`);
  }
  return parts;
}

export function panel(kind: Kind): string {
  const { run, li } = failingBuild(kind);
  const th = info(kind).threshold;
  const H = MAP_TOP + (SMALL / 32) * MAP_C + 4;
  const parts = [
    `<text class="fl-title" x="0" y="17">${esc(TITLES[kind])}</text>`,
    ...chart(kind),
    `<text class="fl-note" x="0" y="${MAP_TOP - 24}">${SMALL} slots at load ${num(LOADS[li], 2)}:</text>`,
    `<text class="fl-note" x="0" y="${MAP_TOP - 7}">${esc(failText(run))}</text>`,
    ...grid(run),
  ];
  const half = FIGURE_SIZES.map((S) => {
    const i = OK[kind][S].findIndex((c) => c * 2 < TRIALS);
    return `${fmt(S)} slots ${i < 0 ? "never" : `from ${num(LOADS[i], 2)}`}`;
  });
  const aria = `${info(kind).label}: fraction of ${TRIALS} builds that succeed against load for tables of ${FIGURE_SIZES.map(fmt).join(", ")} slots${th !== null ? `, with the limiting threshold ${num(th, 3)} marked` : ""}. Fewer than half succeed for ${half.join(", ")}. Below, one failing build in ${SMALL} slots at load ${num(LOADS[li], 2)}: ${failText(run)}.`;
  return `<svg class="fl-chart" viewBox="0 0 ${W} ${H.toFixed(0)}" role="img" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

export interface Props {
  seed?: number;
}

export function render(_props: Props = {}): string {
  return [
    `<figure class="fl">`,
    `<div class="fl-legend" aria-hidden="true">${FIGURE_SIZES.map((S, si) => `<span class="fl-key fl-key-line ${SERIES[si]}">${fmt(S)} slots</span>`).join("")}<span class="fl-key fl-key-th">limit as the table grows</span><span class="fl-key fl-key-used">slot in use</span><span class="fl-key fl-key-bad">slot in the failure</span></div>`,
    `<div class="fl-panels">${KINDS.map((k) => panel(k.id)).join("")}</div>`,
    `<p class="fl-axisnote">Upper plots: the fraction of ${TRIALS} builds that succeed against the load (keys per slot), at every load from ${num(LOADS[0], 2)} to ${num(LOADS[LOADS.length - 1], 2)} in steps of 0.01. Lower maps: one failing build in ${SMALL} slots, 32 per row, at the lowest load where fewer than half of the ${SMALL}-slot builds succeed.</p>`,
    `<figcaption>Simulation on integer keys with seeded 32-bit hashes. Cuckoo filters insert keys one at a time with up to 500 evictions and fail at the first key that does not fit; xor and binary fuse filters peel the 3-uniform hypergraph of key positions; ribbon filters run on-the-fly Gaussian elimination over GF(2) and fail when a key's row is linearly dependent on earlier rows. The vertical line is the load below which a valid layout exists with probability tending to 1 as the table grows and above which it tends to 0. For cuckoo filters the line is the threshold for the existence of a placement, which a random walk limited to 500 evictions does not always find. Ribbon filters of a fixed width have no such constant, since the overhead they need grows with the number of keys.</figcaption>`,
    `</figure>`,
  ].join("");
}

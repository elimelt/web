// The worked example, drawn twice: left to right for a wide page, top to
// bottom for a phone. CSS shows one of them.

import { CRITICAL, EXAMPLE, NETLIST, SHORTEST, analyze, type Node } from "./model.ts";

interface Layout {
  tall: boolean;
  w: number;
  h: number;
  /** Width of every box. */
  box: number;
  at: Record<string, [number, number]>;
}
const WIDE: Layout = {
  tall: false, w: 660, h: 288, box: 104,
  at: {
    R1: [54, 34], R2: [54, 142], R3: [54, 250],
    g1: [192, 88], g2: [192, 190],
    g3: [330, 142], b1: [330, 250],
    g4: [468, 54],
    Q1: [606, 54], Q2: [606, 190], Q3: [606, 250],
  },
};
const TALL: Layout = {
  tall: true, w: 356, h: 452, box: 100,
  at: {
    R1: [54, 36], R2: [178, 36], R3: [302, 36],
    g1: [92, 138], g2: [196, 138],
    g3: [144, 230], b1: [302, 206],
    g4: [74, 322],
    Q1: [74, 418], Q2: [196, 418], Q3: [302, 418],
  },
};
const tallness = (n: string): number => (SHORTEST.includes(n) ? 62 : 44);

const one = (v: number): string => (Math.abs(v) < 1e-9 ? 0 : v).toFixed(1).replace("-", "−");
const signed = (v: number): string => (v > 1e-9 ? "+" : "") + one(v);
const follows = (path: string[], from: string, to: string): boolean => path.includes(from) && path[path.indexOf(from) + 1] === to;

function edge(l: Layout, from: string, to: string): string {
  const cls = follows(CRITICAL, from, to) ? "sn-edge sn-long" : follows(SHORTEST, from, to) ? "sn-edge sn-short" : "sn-edge";
  let [[x0, y0], [x1, y1]] = [l.at[from], l.at[to]];
  // On the tall drawing R1's wire to the MUX passes left of the AND.
  if (l.tall && from === "R1" && to === "g4") x0 = x1 = 30;
  const [ax, ay, bx, by] = l.tall ? [x0, y0 + tallness(from) / 2, x1, y1 - tallness(to) / 2 - 7] : [x0 + l.box / 2, y0, x1 - l.box / 2 - 7, y1];
  const m = l.tall ? (ay + by) / 2 : (ax + bx) / 2;
  const curve = l.tall ? `M${ax} ${ay}C${ax} ${m} ${bx} ${m} ${bx} ${by}` : `M${ax} ${ay}C${m} ${ay} ${m} ${by} ${bx} ${by}`;
  const tip = l.tall ? `M${bx} ${by + 7}l-4 -8h8Z` : `M${bx + 7} ${by}l-8 -4v8Z`;
  return `<g class="${cls}"><path class="sn-line" d="${curve}"/><path class="sn-tip" d="${tip}"/></g>`;
}

function box(l: Layout, n: Node): string {
  const t = analyze(NETLIST, EXAMPLE)[n.id];
  const [x, y] = l.at[n.id];
  const h = tallness(n.id);
  const short = SHORTEST.includes(n.id);
  const [left, right, top] = [x - l.box / 2 + 7, x + l.box / 2 - 7, y - h / 2];
  const cls = ["sn-node", CRITICAL.includes(n.id) ? "sn-long" : "", short ? "sn-short" : ""].join(" ");
  const row = (dy: number, a: string, b: string, c: string) =>
    `<text class="${c}" x="${left}" y="${top + dy}">${a}</text><text class="${c} sn-slack" x="${right}" y="${top + dy}" text-anchor="end">${b}</text>`;
  return (
    `<g class="${cls}" data-node="${n.id}"><rect x="${x - l.box / 2}" y="${top}" width="${l.box}" height="${h}" rx="${n.kind === "gate" ? 12 : 2}"/>` +
    `<text class="sn-name" x="${left}" y="${top + 17}">${n.label}</text>` +
    (n.kind === "gate" ? `<text class="sn-delay" x="${right}" y="${top + 17}" text-anchor="end">${short ? `${one(n.dmin)}–` : ""}${one(n.dmax)}</text>` : "") +
    row(35, `${one(t.latest)} / ${one(t.required)}`, signed(t.slack), "sn-setup") +
    (short ? row(53, `${one(t.earliest)} / ${one(t.holdRequired)}`, signed(t.holdSlack), "sn-hold") : "") +
    `</g>`
  );
}

const ALT =
  "Three registers, five gates and three capturing registers, each with latest arrival, required time and slack. The longest path is R2, XOR, OR, MUX, Q1, with 1 ns of slack. The shortest is R3, BUF, Q3, which misses hold by 0.2 ns.";
const drawing = (l: Layout): string =>
  `<svg class="${l.tall ? "sn-tall" : "sn-wide"}" viewBox="0 0 ${l.w} ${l.h}" role="img" aria-label="${ALT}">` +
  NETLIST.flatMap((n) => n.fanin.map((f) => edge(l, f, n.id))).join("") +
  NETLIST.map((n) => box(l, n)).join("") +
  `</svg>`;

export function render(): string {
  return `${drawing(WIDE)}${drawing(TALL)}
<p class="sn-key">In ns. Each box: latest arrival / needed by, <b>slack</b>. Grey: the gate’s own delay.<br><i class="sn-k-long"></i>longest path<br><i class="sn-k-short"></i>shortest path, with a second row: earliest arrival / not before, <b>hold slack</b></p>`;
}

// A still: pairs of independent waits with mean 1. On the left the pairs that are
// equal to within a fixed time are picked out, on the right those within a fixed share.

import { uniform } from "../uniform.ts";

export const PAIRS = 1500;
export const TOLERANCE = 0.15;
const MAX = 3.5;

export const pairs: [number, number][] = (() => {
  const next = uniform(5);
  const wait = () => -Math.log(1 - next());
  return Array.from({ length: PAIRS }, () => [wait(), wait()]);
})();

export const SIDES = [
  { name: `Within ${TOLERANCE} s`, cls: "fixed", picks: (x: number, y: number) => Math.abs(y - x) < TOLERANCE, density: (x: number) => 2 * Math.exp(-2 * x), mean: 0.5 },
  { name: `Within ${TOLERANCE * 100}%`, cls: "share", picks: (x: number, y: number) => Math.abs(y / x - 1) < TOLERANCE, density: (x: number) => 4 * x * Math.exp(-2 * x), mean: 1 },
];

const S = 200;
const n = (v: number): string => v.toFixed(1);
const at = (v: number): string => n((S * v) / MAX);
const up = (v: number): string => n(S - (S * v) / MAX);
const T = TOLERANCE;
const REGION = [
  `M0 ${up(0)}L${at(T)} ${up(0)}L${at(MAX)} ${up(MAX - T)}V0H${at(MAX - T)}L0 ${up(T)}Z`,
  `M0 ${up(0)}L${at(MAX)} ${up(MAX * (1 - T))}V0H${at(MAX / (1 + T))}Z`,
];

function panel(side: (typeof SIDES)[number], index: number): string {
  const dots = { yes: "", no: "" };
  for (const [x, y] of pairs) if (x < MAX && y < MAX) dots[side.picks(x, y) ? "yes" : "no"] += `M${at(x)} ${up(y)}h0`;
  const f = (v: number) => n(266 - 26 * v);
  const curve = Array.from({ length: 71 }, (_, i) => (MAX * i) / 70).map((x) => `L${at(x)} ${f(side.density(x))}`).join("");
  return `<div class="tt-${side.cls}"><p><b>${side.name}</b></p>
<svg viewBox="-3 -3 206 288" aria-hidden="true"><path class="tt-region" d="${REGION[index]}"/><path class="tt-no" d="${dots.no}"/><path class="tt-yes" d="${dots.yes}"/><path class="tt-axis" d="M0 0V200H200M0 266H200"/>
<path class="tt-curve" d="M0 266${curve}V266Z"/><path class="tt-mean" d="M${at(side.mean)} 210V271"/><text x="${Number(at(side.mean)) + 5}" y="216">limit: ${side.mean} s</text>
<text x="4" y="10">second wait</text><text x="196" y="195" text-anchor="end">first wait</text><text x="0" y="280">0</text><text x="${at(3)}" y="280" text-anchor="middle">3 s</text></svg></div>`;
}

/** Pairs that fit on the drawing. */
export const drawn = pairs.filter(([x, y]) => x < MAX && y < MAX).length;

export function render(): string {
  return `<div class="tt-row" role="img" aria-label="Pairs of random waits. A strip along the diagonal picks the pairs that differ by less than a fixed time, and most of these are short waits, 0.5 seconds on average as the strip gets thinner. A wedge from the corner picks the pairs that differ by less than a fixed percentage, and these average 1 second as the wedge gets thinner.">${SIDES.map(panel).join("")}</div>
<p class="tt-note">Above: ${drawn.toLocaleString("en-US")} random pairs, with the <span class="tt-one">equal</span> <span class="tt-two">ones</span> in colour at a tolerance of ${TOLERANCE} s or ${TOLERANCE * 100}%. Below: density of the first wait among the equal pairs in the limit, as the tolerance shrinks to nothing, and its average.</p>`;
}

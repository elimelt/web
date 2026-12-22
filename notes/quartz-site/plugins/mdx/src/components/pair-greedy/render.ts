// Markup for the pairing exchange figure. The reader's pairing is drawn as
// arcs above the sorted numbers and the greedy pairing as dashed arcs below.
// The SVG is drawn twice, at page and at phone width, so its labels keep a
// readable size; CSS shows one.

import { esc } from "../../shared/format";
import { arcs, bruteForce, exchangeable, greedy, largest, randomPairing, randomValues, relation, spread, type Arc, type Partner } from "./model";

export interface State {
  n: number;
  seed: number;
  values: number[];
  partner: Partner;
  /** A picked point (index) or arc, or nothing. */
  picked: { point: number } | { arc: Arc } | null;
  status: string;
}

export function initialState(n: number, seed: number): State {
  return { n, seed, values: randomValues(n, seed), partner: randomPairing(n, seed), picked: null, status: "" };
}

interface Layout {
  W: number;
  axis: number;
  H: number;
  x0: number;
  x1: number;
  up: number;
  down: number;
  r: number;
}

export const LAYOUTS: Record<"wide" | "narrow", Layout> = {
  wide: { W: 640, axis: 172, H: 262, x0: 40, x1: 600, up: 0.52, down: 0.26, r: 14 },
  narrow: { W: 360, axis: 132, H: 216, x0: 22, x1: 338, up: 0.62, down: 0.38, r: 13 },
};

const same = (a: Arc, b: Arc) => a[0] === b[0] && a[1] === b[1];
const key = (a: Arc) => `${a[0]}-${a[1]}`;

function arcPath(L: Layout, n: number, [i, j]: Arc, above: boolean): { d: string; apexX: number; apexY: number } {
  const step = (L.x1 - L.x0) / (n - 1);
  const xa = L.x0 + i * step;
  const xb = L.x0 + j * step;
  const rx = (xb - xa) / 2;
  const ry = rx * (above ? L.up : L.down);
  const y0 = above ? L.axis - L.r : L.axis + L.r;
  const sweep = above ? 1 : 0;
  return { d: `M${xa} ${y0}A${rx} ${ry} 0 0 ${sweep} ${xb} ${y0}`, apexX: (xa + xb) / 2, apexY: above ? y0 - ry : y0 + ry };
}

export function svg(s: State, layout: "wide" | "narrow"): string {
  const L = LAYOUTS[layout];
  const { n, values, partner } = s;
  const step = (L.x1 - L.x0) / (n - 1);
  const mine = largest(values, partner);
  const g = greedy(n);
  const gl = largest(values, g)!;
  const pickedArc = s.picked && "arc" in s.picked ? s.picked.arc : null;
  const pickedPoint = s.picked && "point" in s.picked ? s.picked.point : -1;
  const parts: string[] = [];

  parts.push(`<line class="pair-greedy-axis" x1="${L.x0 - 12}" x2="${L.x1 + 12}" y1="${L.axis}" y2="${L.axis}"/>`);
  parts.push(`<text class="pair-greedy-side" x="${L.x0 - 12}" y="14">your pairing</text>`);
  parts.push(`<text class="pair-greedy-side" x="${L.x0 - 12}" y="${L.H - 4}">smallest with largest</text>`);

  // Greedy arcs, below.
  for (const a of arcs(g)) {
    const { d, apexX, apexY } = arcPath(L, n, a, false);
    const top = gl.at.some((b) => same(a, b));
    parts.push(`<path class="pair-greedy-garc${top ? " pair-greedy-max" : ""}" d="${d}"/>`);
    if (top) parts.push(`<text class="pair-greedy-sum pair-greedy-max" x="${apexX}" y="${apexY + 13}" text-anchor="middle">${values[a[0]] + values[a[1]]}</text>`);
  }

  // The reader's arcs, above. Picking an arc marks every arc it can be exchanged with.
  const swappable = new Set<string>();
  if (pickedArc) for (const b of arcs(partner)) if (!same(b, pickedArc) && relation(pickedArc, b) !== "nested") swappable.add(key(b));
  for (const a of arcs(partner)) {
    const { d, apexX, apexY } = arcPath(L, n, a, true);
    const top = mine?.at.some((b) => same(a, b));
    const cls = ["pair-greedy-arc", top ? "pair-greedy-max" : "", pickedArc && same(a, pickedArc) ? "pair-greedy-picked" : "", swappable.has(key(a)) ? "pair-greedy-swap" : ""].filter(Boolean).join(" ");
    const sum = values[a[0]] + values[a[1]];
    const label = `Pair ${values[a[0]]} and ${values[a[1]]}, sum ${sum}${top ? ", the largest" : ""}${swappable.has(key(a)) ? ". Exchangeable with the picked pair" : ""}`;
    parts.push(
      `<g class="${cls}" data-arc="${key(a)}" tabindex="0" role="button" aria-pressed="${pickedArc && same(a, pickedArc) ? "true" : "false"}" aria-label="${esc(label)}">`,
      `<path class="pair-greedy-hit" d="${d}"/><path class="pair-greedy-line" d="${d}"/>`,
      `<text class="pair-greedy-sum" x="${apexX}" y="${apexY - 6}" text-anchor="middle">${sum}</text>`,
      `</g>`,
    );
  }

  values.forEach((v, i) => {
    const x = L.x0 + i * step;
    const cls = ["pair-greedy-pt", partner[i] < 0 ? "pair-greedy-free" : "", pickedPoint === i ? "pair-greedy-picked" : ""].filter(Boolean).join(" ");
    const label = `${v}, position ${i + 1} of ${n}, ${partner[i] < 0 ? "unpaired" : `paired with ${values[partner[i]]}`}`;
    parts.push(
      `<g class="${cls}" data-pt="${i}" tabindex="0" role="button" aria-pressed="${pickedPoint === i}" aria-label="${esc(label)}">`,
      `<circle cx="${x}" cy="${L.axis}" r="${L.r}"/>`,
      `<text x="${x}" y="${L.axis}" text-anchor="middle" dominant-baseline="central">${v}</text>`,
      `</g>`,
    );
  });

  return `<svg class="pair-greedy-svg pair-greedy-${layout}" viewBox="0 0 ${L.W} ${L.H}" role="group" aria-label="The numbers in sorted order with the reader's pairing drawn as arcs above and the greedy pairing below">${parts.join("")}</svg>`;
}

export function table(s: State): string {
  const mine = largest(s.values, s.partner);
  const g = largest(s.values, greedy(s.n))!;
  const bf = bruteForce(s.values);
  const pairText = (L: { max: number; at: Arc[] }) => `${L.max} <span class="pair-greedy-of">(${L.at.map(([i, j]) => `${s.values[i]} + ${s.values[j]}`).join(", ")})</span>`;
  const unpaired = s.partner.filter((j) => j < 0).length;
  const rows = [
    ["Yours", mine ? pairText(mine) : `${unpaired} numbers unpaired`],
    ["Smallest with largest", pairText(g)],
    [`Best of all ${bf.pairings.toLocaleString("en-US")} pairings, by brute force`, String(bf.best)],
  ];
  return `<table class="pair-greedy-table"><thead><tr><th scope="col">Pairing</th><th scope="col">Largest pair sum</th></tr></thead><tbody>${rows.map(([a, b]) => `<tr><th scope="row">${a}</th><td>${b}</td></tr>`).join("")}</tbody></table>`;
}

export function summary(s: State): string {
  const ex = exchangeable(s.partner).length;
  if (s.partner.some((j) => j < 0)) return "Pair every number to compare the largest sums.";
  if (!ex) return `Every pair of arcs is nested, which only the smallest-with-largest pairing achieves. Sum of squared spans: ${spread(s.partner)}.`;
  return `${ex} pair${ex === 1 ? "" : "s"} of arcs ${ex === 1 ? "is" : "are"} crossing or side by side. Sum of squared spans: ${spread(s.partner)}.`;
}

export const HINT = "Pick two arcs that cross or sit side by side to exchange their ends; pick two numbers to pair them directly.";

export interface Props {
  n?: number | string;
  seed?: number | string;
}

export function render(props: Props): string {
  const n0 = Number(props.n ?? 8);
  const n = Number.isFinite(n0) ? Math.max(4, Math.min(12, Math.round(n0 / 2) * 2)) : 8;
  const seed = Number(props.seed ?? 8) || 8;
  const s = initialState(n, seed);
  return [
    `<figure class="pair-greedy" data-n="${n}" data-seed="${seed}">`,
    `<div class="pair-greedy-plot" data-part="plot">${svg(s, "wide")}${svg(s, "narrow")}</div>`,
    `<p class="pair-greedy-status" data-part="status" aria-live="polite">${HINT}</p>`,
    `<div class="pair-greedy-readout" data-part="table">${table(s)}</div>`,
    `<p class="pair-greedy-summary" data-part="summary">${summary(s)}</p>`,
    `<div class="pair-greedy-actions"><button type="button" name="shuffle" disabled>Random pairing</button><button type="button" name="numbers" disabled>New numbers</button></div>`,
    `<figcaption>Every sum is computed from the arcs as drawn, and the optimum by enumerating every perfect pairing. The largest sum of each pairing is marked in red. An exchange replaces two arcs by the outer and inner pairs of their four ends; it never raises the largest sum and always raises the sum of squared spans, so repeated exchanges end at the dashed pairing.</figcaption>`,
    `</figure>`,
  ].join("");
}

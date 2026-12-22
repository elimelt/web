// The greedy set cover figure, a static figure built at build time from the
// model: the grid of elements after greedy has finished, with the sets greedy
// took numbered in pick order and each element's charge (or pick number)
// written in, a table of the comparison greedy made at each pick, and the
// totals against the exact optimum.

import { esc } from "../../shared/format";
import { fraction, greedy, harmonic, optimum, preset, prices, runnerUp, type Instance, type Pick } from "./model";

export interface Props {
  preset?: string;
}

export interface State {
  id: string;
  inst: Instance;
  showPrices: boolean;
  picks: Pick[];
  opt: { cost: number; sets: number[] };
}

export function initialState(props: Props = {}): State {
  const p = preset(props.preset);
  return { id: p.id, inst: p.instance, showPrices: p.prices, picks: greedy(p.instance), opt: optimum(p.instance) };
}

const W = 600;
/** Font sizes in SVG units on desktop and on a phone (style.scss). */
export const FONT = { cell: [14, 20], small: [11, 15], bracket: [13, 19], row: [13, 16], cost: [12, 17] };
const money = (x: number): string => x.toFixed(2);
const spansAllRows = (inst: Instance, j: number) => inst.sets[j].rect[0] === 0 && inst.sets[j].rect[1] === inst.rows - 1;

interface Geo {
  left: number;
  top: number;
  cell: number;
  H: number;
}

function geometry(inst: Instance): Geo {
  const left = inst.rows > 1 ? 66 : 8;
  const brackets = inst.sets.filter((_, j) => spansAllRows(inst, j) && inst.sets[j].cells.length > 1).length;
  const top = brackets ? 40 : 8;
  const cell = Math.min(56, (W - left - 8) / inst.cols);
  const below = inst.sets.some((s) => s.cells.length === 1) ? 26 : 6;
  return { left, top, cell, H: top + inst.rows * cell + below };
}

export function chart(state: State): string {
  const { inst, picks } = state;
  const g = geometry(inst);
  const owner = new Map<number, number>();
  picks.forEach((p, k) => p.covered.forEach((e) => owner.set(e, k)));
  const order = new Map(picks.map((p, k) => [p.set, k]));
  const price = prices(picks, picks.length);
  const parts: string[] = [];
  // Brackets above the grid for sets that span every row, numbered in pick order.
  inst.sets.forEach((s, j) => {
    if (!spansAllRows(inst, j) || s.cells.length === 1) return;
    const x0 = g.left + s.rect[2] * g.cell + 3;
    const x1 = g.left + (s.rect[3] + 1) * g.cell - 3;
    const y = g.top - 8;
    const k = order.get(j);
    const name = x1 - x0 > 90 ? s.name : s.name.replace("Block ", "B");
    const label = k === undefined ? name : `${k + 1}. ${name}`;
    parts.push(
      `<g class="sg-bracket${k === undefined ? "" : " sg-picked"}"><path d="M${x0} ${y + 5}V${y}H${x1}V${y + 5}"/>` +
        `<text x="${(x0 + x1) / 2}" y="${y - 6}" text-anchor="middle">${esc(label)}</text></g>`,
    );
  });
  // Row labels on the left for sets that are one whole row.
  inst.sets.forEach((s, j) => {
    if (inst.rows === 1 || s.rect[0] !== s.rect[1]) return;
    const y = g.top + (s.rect[0] + 0.5) * g.cell + 4;
    const opt = state.opt.sets.includes(j) ? " sg-opt" : "";
    parts.push(`<text class="sg-rowname${opt}" x="${g.left - 8}" y="${y}" text-anchor="end">${esc(s.name.replace(" row", ""))}</text>`);
  });
  // The elements: each one's charge, or the number of the pick that covered it.
  for (let r = 0; r < inst.rows; r++) {
    for (let c = 0; c < inst.cols; c++) {
      const e = r * inst.cols + c;
      const x = g.left + c * g.cell;
      const y = g.top + r * g.cell;
      const k = owner.get(e);
      const text = k === undefined ? "" : state.showPrices ? fraction(price.get(e)!) : String(k + 1);
      const cls = text.length > 3 ? "sg-small" : "sg-big";
      parts.push(
        `<g class="sg-cell${k === undefined ? " sg-open" : ` sg-pick${k % 4}`}"><rect x="${x + 2}" y="${y + 2}" width="${g.cell - 4}" height="${g.cell - 4}" rx="4"/>` +
          (text ? `<text class="${cls}" x="${x + g.cell / 2}" y="${y + g.cell / 2 + 4}" text-anchor="middle">${text}</text>` : "") +
          `</g>`,
      );
    }
  }
  // Costs under singletons.
  inst.sets.forEach((s) => {
    if (s.cells.length !== 1) return;
    const e = s.cells[0];
    const x = g.left + ((e % inst.cols) + 0.5) * g.cell;
    const y = g.top + (Math.floor(e / inst.cols) + 1) * g.cell + 16;
    parts.push(`<text class="sg-cost" x="${x}" y="${y}" text-anchor="middle">${fraction(s.cost)}</text>`);
  });
  const n = inst.rows * inst.cols;
  const what = state.showPrices ? "each element labelled with its charge" : "each element labelled with the pick that covered it";
  const aria = `${n} elements and ${inst.sets.length} sets, after greedy's ${picks.length} picks, ${what}.`;
  // The viewBox ends at the grid's right edge, and the drawing is never shown
  // larger than its natural size, so on a phone it fills the width instead of
  // shrinking the empty space to the right of the grid along with the labels.
  const vw = Math.ceil(g.left + inst.cols * g.cell + 8);
  return `<svg class="sg-svg" viewBox="0 0 ${vw} ${g.H}" style="max-width:${vw}px" role="img" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

/** One row per pick: the set greedy took, what it covered, and the best set it passed over. */
export function table(state: State): string {
  const { inst, picks } = state;
  const rows = picks.map((p, k) => {
    const s = inst.sets[p.set];
    const alt = runnerUp(inst, p);
    const altText = alt < 0 ? "–" : inst.weighted ? `${esc(inst.sets[alt].name)}, ${money(inst.sets[alt].cost / p.fresh[alt])}` : `${esc(inst.sets[alt].name)}, ${p.fresh[alt]}`;
    const cells = inst.weighted
      ? `<td>${fraction(s.cost)}</td><td>${p.covered.length}</td><td>${money(p.price)}</td>`
      : `<td>${p.covered.length}</td><td>${fraction(p.price)}</td>`;
    return `<tr><td>${k + 1}</td><td>${esc(s.name)}</td>${cells}<td class="sg-alt">${altText}</td></tr>`;
  });
  const head = inst.weighted
    ? `<th>Pick</th><th>Set</th><th>Cost</th><th>New</th><th>Per new</th><th>Best other (per new)</th>`
    : `<th>Pick</th><th>Set</th><th>New</th><th>Charge each</th><th>Best other (new)</th>`;
  return `<table class="sg-table"><thead><tr>${head}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

export function summary(state: State): string {
  const { inst, picks, opt } = state;
  const optNames = opt.sets.map((j) => inst.sets[j].name).join(" + ");
  if (inst.weighted) {
    const paid = picks.reduce((a, p) => a + inst.sets[p.set].cost, 0);
    return `Greedy paid <b>${money(paid)}</b> = H<sub>${inst.cols}</sub> for ${picks.length} sets; the optimum is <b>${money(opt.cost)}</b> (${esc(optNames)}).`;
  }
  let text = `Greedy used <b>${picks.length}</b> sets; the optimum is <b>${opt.sets.length}</b> (${esc(optNames)}).`;
  if (state.showPrices) {
    const price = prices(picks, picks.length);
    const per = opt.sets.map((j) => `${esc(inst.sets[j].name)} ${money(inst.sets[j].cells.reduce((a, e) => a + (price.get(e) ?? 0), 0))}`);
    const d = Math.max(...opt.sets.map((j) => inst.sets[j].cells.length));
    text += ` The charges sum to ${picks.length}; inside the optimal sets they sum to ${per.join(" and ")}, each at most H<sub>${d}</sub> = ${money(harmonic(d))}.`;
  }
  return text;
}

export function render(props: Props = {}): string {
  const state = initialState(props);
  const what = state.showPrices
    ? "Each square shows the charge its element received, the cost of the pick that covered it divided by the elements that pick newly covered; numbers on the brackets give the pick order."
    : "Each square shows the pick that covered it, and the number under a singleton is its cost.";
  return `<figure class="sg" data-preset="${esc(state.id)}">
<div class="sg-chart">${chart(state)}</div>
<p class="sg-summary">${summary(state)}</p>
<div class="sg-table-wrap">${table(state)}</div>
<figcaption>Greedy set cover computed at build time, ties to the earlier set, and the optimum by exhaustive search. ${what} The table gives the comparison behind each pick.</figcaption>
</figure>`;
}

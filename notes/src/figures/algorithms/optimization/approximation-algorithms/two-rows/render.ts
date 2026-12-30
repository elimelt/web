// Fourteen elements with what each pays. Above a block and beside a row stands
// its button, and past it what the elements of the set pay together.

import { SETS, STATES, decimal, run, sentence } from "./model.ts";

const COLUMNS = SETS[0].cells.length;
const NTH = ["1st", "2nd", "3rd", "4th", "5th"];

export function grid(order: number[], live: boolean): string {
  const r = run(SETS, order);
  const spot = SETS.map((s, i) => (s.kind === "row" ? { row: `${2 + i}`, col: `1 / span ${COLUMNS}` } : { row: "2 / span 2", col: `${s.cells[0] + 1} / span ${s.cells.length / 2}` }));
  const outlines = SETS.map((s, i) => `<i class="tw-${s.kind}${order.includes(i) ? " tw-taken" : ""}" style="grid-row:${spot[i].row};grid-column:${spot[i].col}"></i>`);
  const buttons = SETS.map((s, i) => {
    const at = r.picks.findIndex((p) => p.set === i);
    const [head, foot] = at >= 0 ? [NTH[at], `${r.picks[at].covers} new`] : r.left ? ["take", `${r.fresh[i]} new`] : ["take", "first"];
    const place = s.kind === "row" ? `grid-row:${spot[i].row};grid-column:${COLUMNS + 1}` : `grid-row:1;grid-column:${spot[i].col}`;
    return `<span class="tw-take" style="${place}"><button type="button" data-set="${i}" aria-pressed="${at >= 0}" aria-label="${s.name}, ${at >= 0 ? `taken ${NTH[at]}, ` : ""}${foot === "first" ? "start over with it" : foot}, charges ${decimal(r.gets[i])}"${live ? "" : " disabled"}><b>${head}</b><br>${foot}</button></span>`;
  });
  const cells = r.share.map((x, e) => `<span class="tw-cell${x ? "" : " tw-open"}" style="grid-row:${2 + Math.floor(e / COLUMNS)};grid-column:${(e % COLUMNS) + 1}"><b>${x ? (x === 1 ? "1" : `1/${x}`) : ""}</b></span>`);
  const gets = SETS.map((s, i) => {
    const place = s.kind === "row" ? `grid-row:${spot[i].row};grid-column:${COLUMNS + 2}` : `grid-row:4;grid-column:${spot[i].col}`;
    return `<span class="tw-gets" style="${place}">sum<br><b>${decimal(r.gets[i])}</b></span>`;
  });
  return [...outlines, ...cells, ...gets, ...buttons].join("");
}

export const render = (order: number[] = STATES.greedy): string => `<div class="tw-grid" data-part="grid">${grid(order, false)}</div>
<p class="tw-say" data-part="say" aria-live="polite">${sentence(run(SETS, order))}</p>`;

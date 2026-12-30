import { count } from "#lib/format.ts";
import { SIZE, search, type Mark } from "./model.ts";

export const MARKS: [Mark, string][] = [
  ["late", "when it leaves the queue"],
  ["joining", "when it joins the queue"],
  ["skip", "when it leaves, and skip it if it leaves again"],
];
export const FIRST = { mark: "late" as Mark, cell: 2 * SIZE + 3 };

const times = (n: number): string => (n === 1 ? "once" : n === 2 ? "twice" : `${count(n)} times`);

const where = (u: number, v: number): string => (u === v - 1 ? "the cell on its left" : "the cell above");

export function readout(mark: Mark, v: number): string {
  const { left, added } = search(mark);
  if (v === 0) return "The search starts here, so this cell is in the queue from the beginning.";
  const by = added[v];
  const says = `Row ${Math.floor(v / SIZE) + 1}, column ${(v % SIZE) + 1} leaves the queue <b>${times(left[v])}</b>.`;
  if (mark === "joining") return `${says} ${where(by[0][0], v).replace("the", "The")} was visited first and marked it.`;
  if (by.length === 1) {
    const [u, k] = by[0];
    return `${says} ${where(u, v).replace("the", "The")} was visited ${times(k)} and added it.`;
  }
  if (mark === "skip") return `${says} The cell above and the cell on its left each added it, and the second copy is thrown away.`;
  return `${says} It was added on ${by.map(([u, k]) => `${k === 1 ? "the one visit" : `each of ${count(k)} visits`} to ${where(u, v)}`).join(" and on ")}.`;
}

export function totals(mark: Mark): string {
  const { total, peak } = search(mark);
  return `${count(total)} ${mark === "skip" ? "entries in the queue" : "visits"} for ${SIZE * SIZE} cells. At its longest the queue holds ${count(peak)}.`;
}

export function cells(mark: Mark, at: number): string {
  const { left, added } = search(mark);
  const by = new Set(added[at].map(([u]) => u));
  let html = "";
  for (let r = 0; r < SIZE; r++) {
    html += '<div role="row">';
    for (let c = 0; c < SIZE; c++) {
      const v = r * SIZE + c, n = left[v];
      const cls = v === at ? "mg-at" : by.has(v) ? (v === at - 1 ? "mg-by mg-right" : "mg-by mg-down") : "";
      const name = `row ${r + 1}, column ${c + 1}${v === 0 ? ", the start" : ""}: leaves the queue ${times(n)}`;
      html += `<button type="button" role="gridcell" data-v="${v}" class="${cls}" aria-selected="${v === at}" tabindex="${v === at ? 0 : -1}" aria-label="${name}" style="--heat:${Math.round((Math.log2(n) / 8) * 34)}%">${count(n)}</button>`;
    }
    html += "</div>";
  }
  return html;
}

export function render(): string {
  const { mark, cell } = FIRST;
  return `<div class="mg-body"><div class="mg-grid" role="grid" aria-label="How often each cell of the grid leaves the queue" data-part="grid">${cells(mark, cell)}</div>
<div class="mg-side">
  <p class="mg-read" data-part="read" aria-live="polite">${readout(mark, cell)}</p>
  <fieldset><legend>Mark a cell</legend>${MARKS.map(([m, words]) => `<label><input type="radio" name="mg-mark" value="${m}"${m === mark ? " checked" : ""}> <span>${words}</span></label>`).join("")}</fieldset>
  <p class="mg-total" data-part="total" aria-live="polite">${totals(mark)}</p>
</div></div>`;
}

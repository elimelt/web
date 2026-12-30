// Markup for OpenRow: the bank, its amplifiers, and one bar per load.
import { CHASE, COLUMNS, ROWS, TIMES, ns, run, type Load } from "./model.ts";

export const START: [number, number][] = [[2, 3], [2, 6], [4, 5]];
const KEPT = 4;
const range = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
const pct = (v: number) => `${+((v / CHASE) * 100).toFixed(2)}%`;

export const cellClass = (last: Load, row: number, column: number): string =>
  row !== last.row ? "" : column === last.column ? "or-on or-out" : "or-on";

export const amps = (last: Load): string =>
  range(COLUMNS).map((c) => `<span class="${cellClass(last, last.row, c)}">${last.row}</span>`).join("");

const bar = (l: Load | undefined, fresh: boolean): string =>
  l
    ? `<li${fresh ? ' class="or-fresh"' : ""}><span class="or-name">row ${l.row}, column ${l.column}</span><span class="or-track">${l.steps
        .map((s) => `<i class="or-${s}" style="width:${pct(TIMES[s])}">${s}</i>`)
        .join("")}<b>${ns(l)} ns</b></span></li>`
    : `<li class="or-empty" aria-hidden="true"><span class="or-name">press a cell</span><span class="or-track"></span></li>`;

export function log(all: Load[]): string {
  const last = all.slice(-KEPT);
  return range(KEPT).map((_, i) => bar(last[i], i === last.length - 1)).join("");
}

export function render(): string {
  const all = run(START);
  const last = all[all.length - 1];
  const cells = range(ROWS)
    .map(
      (r) =>
        `<div class="or-row" role="row"><span class="or-label" role="rowheader">row ${r}</span>${range(COLUMNS)
          .map((c) => `<button type="button" role="gridcell" data-row="${r}" data-column="${c}" class="${cellClass(last, r, c)}" aria-label="Load from row ${r}, column ${c}" tabindex="${r === 4 && c === 5 ? 0 : -1}" disabled></button>`)
          .join("")}</div>`,
    )
    .join("");
  return `<div class="or-two"><div class="or-bank"><div role="grid" aria-label="Cells" data-part="cells">${cells}</div>
<div class="or-row or-amps"><span class="or-label">amplifiers</span><span class="or-copy" data-part="amps" aria-hidden="true">${amps(last)}</span></div></div>
<div class="or-log"><ol data-part="log" aria-live="polite">${log(all)}</ol>
<p class="or-end"><span>full width: 97.4 ns, one step of the chase</span></p></div></div>
<p class="or-key">A corner of one bank. Each cell stands for the 64 bytes that one load brings in, and the number in the amplifiers is the open row. Times from the <a href="https://www.igorslab.de/wp-content/uploads/2024/05/16gb_ddr5_sdram_dierevd.pdf">data sheet of a DDR5-5600 part</a>.</p>`;
}

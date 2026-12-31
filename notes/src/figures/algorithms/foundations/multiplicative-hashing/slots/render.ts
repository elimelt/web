// Markup for the table: 16 rows of 64 slots, shaded by the number of keys in each.

import { count } from "#lib/format.ts";
import { RANDOM, SIZE, STEPS, fill, type State, type Table } from "./model.ts";

export const START: State = { step: 1, constant: "golden", end: "top" };
const COLUMNS = 64;
const ROWS = SIZE / COLUMNS;

/** One path for each shade: empty, one key, two, three or more. */
export function cells({ load }: Table): string {
  const d = ["", "", "", ""];
  load.forEach((n, i) => (d[Math.min(n, 3)] += `M${i % COLUMNS} ${Math.floor(i / COLUMNS)}h.86v.86h-.86z`));
  return d.map((path, n) => `<path class="ms-${n}" d="${path}"/>`).join("");
}

export const words = (t: Table): string =>
  `<b>${count(t.used)}</b> of ${count(SIZE)} slots ${t.used === 1 ? "is" : "are"} used, and ${t.used === 1 ? "it holds every key" : t.fullest === 1 ? "each holds one key" : `the fullest holds ${count(t.fullest)} keys`}.`;

export const spoken = (t: Table): string => `The table: ${count(t.used)} of ${count(SIZE)} slots used, ${count(t.fullest)} in the fullest`;

const group = (name: string, label: string, options: [value: string | number, text: string][], on: string | number): string =>
  `<div class="ms-group" role="radiogroup" aria-label="${label}"><span aria-hidden="true">${label}</span>${options
    .map(([value, text]) => `<label><input type="radio" name="${name}" value="${value}"${value === on ? " checked" : ""} disabled><span>${text}</span></label>`)
    .join("")}</div>`;

export function render(): string {
  const table = fill(START);
  return `<div class="ms-controls">
${group("step", "Keys: multiples of", STEPS.map((s) => [s, count(s)]), START.step)}
${group("constant", "Constant", [["golden", "golden ratio"], ["sparse", "Linux 4.5"]], START.constant)}
${group("end", "Slot from the", [["top", "top 10 bits"], ["low", "low 10 bits"]], START.end)}
</div>
<svg viewBox="0 0 ${COLUMNS} ${ROWS}" role="img" aria-label="${spoken(table)}" data-part="table">${cells(table)}</svg>
<p class="ms-legend" aria-hidden="true"><i class="ms-0"></i>empty<i class="ms-1"></i>1 key<i class="ms-2"></i>2<i class="ms-3"></i>3 or more</p>
<p class="ms-status"><output name="status">${words(table)}</output> A random function would use about ${Math.round(RANDOM)}.</p>`;
}

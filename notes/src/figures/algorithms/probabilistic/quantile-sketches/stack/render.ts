// KLL's buffers at the end of one run (stack.py), top level first,
// on the same axis as the two rulers.

import { count } from "#lib/format.ts";
import { at } from "../rulers/model.ts";
import data from "./data.json" with { type: "json" };

export { data };

export function render(): string {
  const rows = data.levels.map(({ room, halved, values }, h) => {
    const marks = values.map((v) => `<i style="left:${(100 * at(v)).toFixed(1)}%"></i>`).join("");
    return `<tr><th scope="row">${2 ** h}</th><td class="qs-marks"><div>${marks}</div></td><td>${values.length}</td><td>${room}</td><td>${count(halved)}</td></tr>`;
  });
  const ticks = [1, 100, 10000].map((v) => `<span style="left:${(100 * at(v)).toFixed(2)}%">${count(v)}</span>`).join("");
  return `<table><thead><tr><th scope="col">counts for</th><th scope="col">the values kept</th><th scope="col">held</th><th scope="col">room</th><th scope="col">halved</th></tr></thead>
<tbody>${rows.reverse().join("")}</tbody>
<tfoot><tr><td></td><td class="qs-ticks">${ticks}</td><td colspan="3"></td></tr></tfoot></table>
<p class="qs-caption">The buffers of a KLL sketch after all ${count(data.read)} timings, on the same axis as the marks above. New values enter at the bottom.</p>`;
}

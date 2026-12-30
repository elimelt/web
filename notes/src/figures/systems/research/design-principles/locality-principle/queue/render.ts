// Markup for the queue: a row for each program, waiting as a line and running
// as a bar, on one time scale for every way of letting them in.

import schedules from "./schedules.json" with { type: "json" };
import type { Row } from "./model.ts";

export const ALL = schedules as unknown as Record<string, Row[]>;
/** Time across the figure, in units of 100,000 references. */
const WIDE = 1500;

const at = (t: number) => `${((100 * t) / WIDE).toFixed(2)}%`;
const end = (r: Row) => r.stays.at(-1)![1];
export const last = (rows: Row[]) => Math.max(...rows.map(end));

export function rowsHtml(key: string): string {
  const together = ALL["12"];
  return ALL[key]
    .map((r, i) => {
      const bars = r.stays.map(([a, b]) => `<i style="left:${at(a)};width:${at(b - a)}"></i>`).join("");
      const mark = key === "12" ? "" : `<u style="left:${at(end(together[i]))}"></u>`;
      return `<li class="lq-${r.name}"><span>${r.name}</span><div><s style="width:${at(end(r))}"></s>${bars}${mark}<b style="left:${at(end(r))}">${Math.round(end(r) / 10)}</b></div></li>`;
    })
    .join("");
}

export function statusHtml(key: string): string {
  const how = key === "fit" ? "Let in when they fit" : key === "1" ? "One at a time" : key === "12" ? "All twelve at once" : `At most ${key} at a time`;
  return `<b>${how}:</b> the last program is done at ${Math.round(last(ALL[key]) / 10)} million.`;
}

export function render(): string {
  return `<div class="lq-controls"><label>Running at a time <input type="range" name="cap" min="1" max="12" step="1" value="12" aria-label="Most programs running at a time" disabled><output data-part="cap-now">12</output></label>
<button type="button" name="fit" aria-pressed="false" disabled>only those that fit</button></div>
<ol data-part="rows">${rowsHtml("12")}</ol>
<p class="lq-key"><i></i>running <s></s>waiting <u></u>done here if all twelve run at once. Numbers are millions of references.</p>
<p data-part="status" aria-live="polite">${statusHtml("12")}</p>`;
}

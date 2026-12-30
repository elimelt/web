import { ABCD } from "../link/cases.ts";
import { flowsOf } from "../link/model.ts";
import { bytes, hue, ms, name, plotHtml } from "../link/render.ts";
import { FLUID, LAST, MOST, run, STEP, TOTAL, type Result } from "./model.ts";

/** One row per flow: a mark at each packet's number. */
export function numbersHtml(r: Result): string {
  const rows = flowsOf(ABCD).map((f) => {
    const marks = ABCD.filter((p) => p.flow === f).map((p) => `<span class="lc-mark" title="${name(p)}: ${bytes(r.number[p.id])}" style="left:${((100 * r.number[p.id]) / LAST).toFixed(2)}%"></span>`);
    const start = f === "D" ? `<span class="lc-start" style="width:${((100 * r.start) / LAST).toFixed(2)}%"></span>` : "";
    return `<div class="lc-flow" style="--hue:${hue(f)}"><b>${f}</b><div class="lc-line">${start}${marks.join("")}</div></div>`;
  });
  return rows.join("");
}

export const sayHtml = (r: Result): string =>
  r.worst ? `${name(r.worst)} leaves ${ms(r.by)} after the fluid link has ended it, the latest of all.` : `<span class="fl-good">No packet leaves later than on the fluid link.</span>`;

export function render(): string {
  const r = run(0);
  const ticks = [0, 1000, 2000, 3000, 4000].map((n) => `<span style="left:${((100 * n) / LAST).toFixed(2)}%">${bytes(n)}</span>`).join("");
  return `${plotHtml({ ps: ABCD, f: FLUID, out: r.out, total: TOTAL, wireName: "Wire, lowest number first", fluidName: "Fluid link: D turns up at 3.1 ms" })}
<p class="fl-say" data-part="say" aria-live="polite">${sayHtml(r)}</p>
<label class="fl-row"><span>Count D's bytes from <output data-part="start">0</output></span><input type="range" name="from" min="0" max="${MOST}" step="${STEP}" value="0" disabled></label>
<p class="fl-name lc-name">Each packet's number</p>
<div data-part="numbers" aria-hidden="true">${numbersHtml(r)}</div>
<div class="fl-axis lc-axis" aria-hidden="true">${ticks}</div>`;
}

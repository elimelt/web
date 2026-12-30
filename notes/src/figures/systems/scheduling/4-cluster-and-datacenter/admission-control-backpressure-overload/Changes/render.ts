import { bars, box, dots, path } from "../bars.ts";
import measured from "../measured.json" with { type: "json" };
import stored from "./data.json" with { type: "json" };
import { CHANGES, SECONDS, back, type Change, type Data } from "./model.ts";

export const data = stored as Data;
const MAX = 2000;
const HIDE = 6;
const share = (id: string): number => {
  const tail = (xs: number[]) => xs.slice(-10).reduce((a, b) => a + b, 0);
  return tail(data.answered[id]) / tail(data.callers);
};

/** Whether the service recovers, and the sentence that says so. */
export function verdict(c: Change): { back: boolean; text: string } {
  const at = back(data, c.id);
  if (at < 0) return { back: false, text: share(c.id) > 0.2 ? `Does not recover: ${Math.round(share(c.id) * 100)}% of callers are answered.` : "Does not recover." };
  return { back: true, text: at <= HIDE ? "No outage." : `Recovers at second ${at}.` };
}

const row = (c: Change): string => {
  const recorded = c.recorded ? dots(measured.spike[c.recorded].goodput, MAX, SECONDS) : "";
  return `<li data-change="${c.id}">
<p class="ag-what"><b>${c.name}.</b> ${c.how}</p>
<div class="ag-plot">${box(SECONDS, path("ag-good", bars(data.answered[c.id], MAX)))}${recorded}</div>
<p class="ag-verdict">${verdict(c).text}</p>
</li>`;
};

export function render(): string {
  return `<ol>${CHANGES.map(row).join("")}</ol>
<p class="ag-foot">Callers answered in time per second, over ${SECONDS} seconds. The spike is in seconds 4 and 5. Bars are simulated, and dots are the real server.</p>`;
}

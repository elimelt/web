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

/** Whether the service comes back, and the sentence that says so. */
export function verdict(c: Change): { back: boolean; text: string } {
  const at = back(data, c.id);
  if (at < 0) return { back: false, text: share(c.id) > 0.2 ? `Gets stuck, with ${Math.round(share(c.id) * 100)}% of callers answered.` : "Stays down." };
  return { back: true, text: at <= HIDE ? "Never goes down." : `Comes back, at second ${at}.` };
}

const row = (c: Change): string => {
  const recorded = c.recorded ? dots(measured.spike[c.recorded].goodput, MAX, SECONDS) : "";
  return `<li data-change="${c.id}">
<p class="ag-what"><b>${c.name}.</b> ${c.how}</p>
<div class="ag-plot">${box(SECONDS, path("ag-good", bars(data.answered[c.id], MAX)))}${recorded}
<div class="ag-cover" style="left:${(HIDE / SECONDS) * 100}%" hidden><button type="button" value="back" aria-label="${c.name}: comes back">Comes back</button><button type="button" value="down" aria-label="${c.name}: doesn't come back">Doesn't</button></div></div>
<p class="ag-verdict" aria-live="polite">${verdict(c).text}</p>
</li>`;
};

export function render(): string {
  return `<ol>${CHANGES.map(row).join("")}</ol>
<p class="ag-foot">Callers answered in time, per second, over ${SECONDS} seconds. The spike is in seconds 4 and 5. Simulated, and dots are the real server. <button type="button" name="all" hidden>Show all</button></p>`;
}

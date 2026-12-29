// Markup for the leak figure: eight addresses, each a bar as long as the
// number of bits still unknown. The faint part is what the leak gave away.

import { MOST, REGIONS, alone, left, places, type Layout, type Region } from "./model.ts";

export interface State { layout: Layout; leaked: Region | "" }
export const START: State = { layout: "pie", leaked: "mmap" };

const width = (bits: number): string => `width:${((bits / MOST) * 100).toFixed(1)}%`;

export function rowsHtml(s: State, live = true): string {
  return REGIONS.map((r, i) => {
    const was = alone(s.layout, r.id);
    const now = left(s.layout, s.leaked, r.id);
    const known = s.leaked === r.id;
    const words = known ? "leaked" : now === 0 ? (was === 0 ? "fixed" : "1 place: known") : `${places(now)} places`;
    const head = i && REGIONS[i - 1].group === r.group ? "" : `<p class="ml-group">${r.group}</p>`;
    return `${head}<button type="button" name="leak" value="${r.id}" aria-pressed="${known}"${live ? "" : " disabled"}><span class="ml-name">${r.name}</span><span class="ml-bar"><i class="ml-was" style="${width(was)}"></i><i class="ml-now" style="${width(now)}"></i></span><span class="ml-words${now < was || known ? " ml-less" : ""}">${words}</span></button>`;
  }).join("");
}

export function render(): string {
  return `<p class="ml-ask">Leak the address of one of these:</p><div class="ml-rows" data-part="rows">${rowsHtml(START, false)}</div>
<label class="ml-fixed"><input type="checkbox" name="fixed" disabled> compile the program without PIE</label>
<p class="ml-note">Bars count unknown address bits, 0 to 30: one bit more is twice the places. Pale: before the leak.</p>`;
}

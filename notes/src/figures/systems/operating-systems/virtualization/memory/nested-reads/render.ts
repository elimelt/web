// The 24 reads as a grid: a column for each step of the guest's walk, read
// downwards. The host's four reads find the guest's entry under them.

import { WALKS, fresh, repeats, times } from "./model.ts";

export const hex = (n: number): string => n.toString(16);
export const NAMES = ["the data page", "the page after it", "a page of the stack"];
const COLUMNS = [["level 4", "L4"], ["level 3", "L3"], ["level 2", "L2"], ["level 1", "L1"], ["the page", "page"]];

/** Column and row of read i: four of the host's and one of the guest's in each column. */
const place = (i: number) => ({ column: Math.floor(i / 5), row: i % 5 });

export function scoreHtml(k: number): string {
  const n = fresh(k);
  return k ? `24 reads. <b>${n}</b> of the addresses were not read by the first walk.` : `24 reads, <b>${n}</b> different addresses.`;
}

export function detailHtml(k: number, i: number): string {
  const r = WALKS[k].reads[i];
  const { column } = place(i);
  const n = times(k, i);
  const aim = r.who === "host" ? (column < 4 ? `used to find the guest's level ${4 - column} entry` : "used to find the page itself") : "one step of the guest's walk";
  const leads = r.who === "guest" ? (r.level > 1 ? "the guest-physical address of the guest's next table" : "the guest-physical address of the page") : r.level > 1 ? "the host's next table" : column < 4 ? "the page that holds the guest's entry" : "the page itself";
  return `Read ${i + 1}: the ${r.who}'s level ${r.level} entry, ${aim}. It holds <code>${hex(r.leads)}</code>, ${leads}. ${n > 1 ? `This address is read <b>${n} times</b> in the walk.` : "This address is read once."}`;
}

export function gridHtml(k: number, chosen: number | null): string {
  const { reads, text } = WALKS[k];
  const again = repeats(k);
  const at = chosen === null ? -1 : reads[chosen].at;
  const cell = (row: number, column: number): string => {
    const i = column * 5 + row;
    if (i > 23) return `<td class="nr-found">${text.replace("found: ", "")}</td>`;
    const r = reads[i];
    const on = r.at === at;
    return `<td><button type="button" data-i="${i}" class="nr-${r.who}${again[i] ? " nr-again" : ""}${on ? " nr-same" : ""}" aria-pressed="${on}" tabindex="${i === (chosen ?? 0) ? 0 : -1}" aria-label="Read ${i + 1}, ${r.who} level ${r.level}, address ${hex(r.at)}${again[i] ? ", read before" : ""}">${hex(r.at)}</button></td>`;
  };
  const rows = [0, 1, 2, 3, 4].map((row) => `<tr><th scope="row">${row < 4 ? `<span class="nr-wide">host's level ${4 - row}</span><span class="nr-narrow">host L${4 - row}</span>` : `<span class="nr-wide">guest's entry</span><span class="nr-narrow">guest</span>`}</th>${[0, 1, 2, 3, 4].map((c) => cell(row, c)).join("")}</tr>`);
  return `<table><thead><tr><td class="nr-corner"></td>${COLUMNS.map(([w, n], i) => `<th scope="col"><span class="nr-wide">${i < 4 ? "guest's " : ""}${w}</span><span class="nr-narrow">${n}</span></th>`).join("")}</tr></thead><tbody>${rows.join("")}</tbody></table>`;
}

export function render(): string {
  return `<fieldset class="nr-pick"><legend>Translate</legend>${NAMES.map((n, k) => `<label><input type="radio" name="nr-walk" value="${k}"${k ? "" : " checked"} disabled> ${n} <code>${hex(WALKS[k].va)}</code></label>`).join("")}</fieldset>
<div data-part="grid">${gridHtml(0, null)}</div>
<p class="nr-foot"><span data-part="score" aria-live="polite">${scoreHtml(0)}</span> <span class="nr-key"><i class="nr-host"></i> host's table <i class="nr-guest"></i> guest's table <i class="nr-again"></i> read before</span></p>
<p class="nr-detail" data-part="detail" aria-live="polite">The reads go down each column, starting with the leftmost. Select an address to see what it holds and how often it is read.</p>`;
}

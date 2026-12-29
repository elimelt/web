// Markup for the reloads: one row per page load, with the log as a row of
// numbered cells filled up to the position that answered.

import { esc } from "#lib/format.ts";
import { MACHINES, THREAD, YOURS, position, quoted } from "../thread.ts";
import { type Load, OPENING, last, session } from "./model.ts";

const list = (ns: number[]): string => (ns.length < 2 ? `${ns[0]}` : `${ns.slice(0, -1).join(", ")} and ${ns[ns.length - 1]}`);
const seconds = (s: number): string => `${s.toFixed(1)} s`;

/** What is wrong with a page, in words. */
export function verdict(l: Load): string {
  if (!l.missing.length) return "";
  const read = l.missing.filter((n) => n !== YOURS);
  if (!read.length) return "Your message isn’t there.";
  const were = `${list(read)} ${read.length > 1 ? "have" : "has"}`;
  // Before the second page the only thing you know of beyond your own message is what stood above it.
  return l.missing.includes(YOURS) ? `Yours isn’t there, and ${were} gone.` : `Message ${were} gone again.`;
}

function tape(written: number, read: number, missing: number[]): string {
  const cells = THREAD.map((_, i) => {
    const n = i + 1;
    const kind = n <= read ? "read" : missing.includes(n) ? "gone" : n <= written ? "behind" : "later";
    return `<i class="rr-${kind}">${n > written ? "" : n}</i>`;
  }).join("");
  return `<span class="rr-tape" aria-hidden="true">${cells}</span>`;
}

const chips = (row: number, l: Load, live: boolean): string =>
  MACHINES.map((m) => {
    const at = position(m, l.asked);
    return `<label><input type="radio" name="rr-${row}" value="${m}"${m === l.machine ? " checked" : ""}${live ? "" : " disabled"}><span>${m} <b>${at}</b></span></label>`;
  }).join("");

const row = (i: number, l: Load, carry: boolean): string => {
  const wait = l.answered - l.asked;
  const waited = carry && wait > 0.001 ? `<span class="rr-wait">Waits ${seconds(wait)} to reach ${l.floor}.</span> ` : "";
  const wrong = verdict(l);
  return `<div class="rr-row" data-row="${i}">
<span class="rr-when">Page at ${seconds(l.asked)}</span>
<span class="rr-pick" role="radiogroup" aria-label="Who answers the page at ${seconds(l.asked)}">${chips(i, l, true)}</span>
${tape(l.written, l.read, l.missing)}
<span class="rr-says">${waited}Ends with ${esc(quoted(last(l.read)))}${wrong ? ` <b>${wrong}</b>` : ""}</span>
</div>`;
};

export const rowsHtml = (loads: Load[], carry: boolean): string => loads.map((l, i) => row(i, l, carry)).join("\n");

export function render(): string {
  const rows = rowsHtml(session(OPENING, false), false).replaceAll('type="radio"', 'type="radio" disabled');
  return `<div class="rr-row rr-post">
<span class="rr-when">You post at 0.0 s</span>
<span class="rr-pick">to the leader</span>
${tape(YOURS, YOURS, [])}
<span class="rr-says">“${esc(last(YOURS))}” is message ${YOURS}.</span>
</div>
<div data-part="rows">${rows}</div>
<p class="rr-key" aria-hidden="true"><span><span class="rr-tape"><i class="rr-read"></i></span>on the page</span> <span><span class="rr-tape"><i class="rr-gone"></i></span>seen before, missing now</span> <span><span class="rr-tape"><i class="rr-behind"></i></span>on the leader, new to you</span></p>
<label class="rr-carry"><input type="checkbox" name="carry" disabled> Send along the furthest position this browser has seen, and have the machine wait until it is there</label>`;
}

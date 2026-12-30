// Markup for the reloads: one row per read, with the log as a row of
// numbered cells filled up to the position that answered.

import { esc } from "#lib/format.ts";
import { MACHINES, THREAD, YOURS, position, quoted } from "../thread.ts";
import { type Load, OPENING, last, session } from "./model.ts";

const list = (ns: number[]): string => (ns.length < 2 ? `${ns[0]}` : `${ns.slice(0, -1).join(", ")} and ${ns[ns.length - 1]}`);
const seconds = (s: number): string => `${s.toFixed(1)} s`;

/** What is wrong with a read, in words. */
export function verdict(l: Load): string {
  if (!l.missing.length) return "";
  return l.missing.length > 1 ? `Messages ${list(l.missing)} are missing.` : `Message ${l.missing[0]} is missing.`;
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
<span class="rr-when">Read at ${seconds(l.asked)}</span>
<span class="rr-pick" role="radiogroup" aria-label="Server for the read at ${seconds(l.asked)}">${chips(i, l, true)}</span>
${tape(l.written, l.read, l.missing)}
<span class="rr-says">${waited}Ends with ${esc(quoted(last(l.read)))}${wrong ? ` <b>${wrong}</b>` : ""}</span>
</div>`;
};

export const rowsHtml = (loads: Load[], carry: boolean): string => loads.map((l, i) => row(i, l, carry)).join("\n");

export function render(): string {
  const rows = rowsHtml(session(OPENING, false), false).replaceAll('type="radio"', 'type="radio" disabled');
  return `<div class="rr-row rr-post">
<span class="rr-when">Write at 0.0 s</span>
<span class="rr-pick">to the leader</span>
${tape(YOURS, YOURS, [])}
<span class="rr-says">“${esc(last(YOURS))}” is message ${YOURS}, the client’s own.</span>
</div>
<div data-part="rows">${rows}</div>
<p class="rr-key" aria-hidden="true"><span><span class="rr-tape"><i class="rr-read"></i></span>returned</span> <span><span class="rr-tape"><i class="rr-gone"></i></span>written or read before, now missing</span> <span><span class="rr-tape"><i class="rr-behind"></i></span>on the leader, not yet read</span></p>
<label class="rr-carry"><input type="checkbox" name="carry" disabled> Send the furthest position seen with each read, and have the server wait until it has reached it</label>`;
}

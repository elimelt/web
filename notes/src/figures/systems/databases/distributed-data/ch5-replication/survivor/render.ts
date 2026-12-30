// Markup for the failover: two logs side by side, position by position, and
// what a client that carries position 9 gets from the new leader.

import { esc } from "#lib/format.ts";
import { THREAD, quoted } from "../thread.ts";
import { ARRIVE, TOKEN, type Follower, after } from "./model.ts";

const FIRST = 5;
const LAST = 11;
/** Messages the new leader has taken at first: enough for its log to reach the old position. */
export const START = 1;
/** Messages the figure has room for after promoting this one. */
export const room = (f: Follower): number => Math.min(ARRIVE.length, LAST - after(f, 0).shared);

export function logsHtml(f: Follower, k: number): string {
  const s = after(f, k);
  const rows = Array.from({ length: LAST - FIRST + 1 }, (_, i) => {
    const n = FIRST + i;
    const old = THREAD[n - 1]?.text;
    const now = s.log[n - 1];
    const lost = s.lost.includes(n);
    return `<tr${n === TOKEN ? ' class="rs-token"' : ""}><th scope="row">${n}</th><td class="${lost ? "rs-lost" : old ? "rs-same" : ""}">${old ? esc(old) : ""}</td><td class="${n > s.shared ? (now ? "rs-new" : "") : "rs-same"}">${now ? esc(now) : ""}</td></tr>`;
  }).join("");
  return `<table><thead><tr><th scope="col"><span class="rs-hide">position</span></th><th scope="col">old leader, stopped</th><th scope="col">${f}, now the leader</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function answersHtml(f: Follower, k: number): string {
  const s = after(f, k);
  const end = s.log[s.log.length - 1];
  const bare = s.bare === "waits" ? `waits, because the log ends at ${s.log.length}.` : `gets a thread that ends with ${esc(quoted(end))} <b>“${esc(THREAD[TOKEN - 1].text)}” is missing, and no error is reported.</b>`;
  return `<p><span><code>${TOKEN}</code></span><span>${bare}</span></p><p><span><code>${TOKEN}, timeline 1</code></span><span>gets an error: timeline 1 ended at ${s.shared}, so entry ${TOKEN} is lost.</span></p>`;
}

const pick = (f: Follower, on: boolean): string => `<label><input type="radio" name="promoted" value="${f}"${on ? " checked" : ""} disabled><span>${f}, at ${after(f, 0).shared}</span></label>`;

export function render(): string {
  return `<div class="rs-bar"><span role="radiogroup" aria-label="Follower to promote" class="rs-pick">Promote ${pick("near", true)}${pick("far", false)}</span><button type="button" data-part="arrive" disabled>Add a message</button></div>
<div data-part="logs">${logsHtml("near", START)}</div>
<div class="rs-asks">A client that has read “${esc(THREAD[TOKEN - 1].text)}” asks a follower of the new leader for the thread and sends
<div data-part="answers" aria-live="polite">${answersHtml("near", START)}</div></div>`;
}

import { FIRST, GROW, HOURS, PAUSE, rulesOf, run, start, sum, type Hold, type Hour, type State } from "./model.ts";

export const SLOTS = 19; // the most columns any plan needs
const W = 11;
const H = 28;
const SHORT = ["laptop", "password", "session", "service key"];

/** A column for each thing: the first four keep theirs, a later one takes the first that is free. */
export function columns(hours: Hour[]): Map<number, number> {
  const at = new Map<number, number>(FIRST.map((_, i) => [i, i]));
  const last: number[] = []; // the last hour in which each column was in use
  hours.forEach(({ holds }, h) => {
    for (const { id } of holds) {
      if (!at.has(id)) {
        let c = FIRST.length;
        while (last[c] !== undefined && last[c] >= h) c++;
        at.set(id, c);
      }
      last[at.get(id)!] = h;
    }
  });
  return at;
}

/** One hour of one thread, from top to bottom. */
function thread(x: Hold, column: number): string {
  const c = column * W + W / 2;
  const line = (cls: string, a: number, b: number) => `<line class="${cls}" x1="${c}" x2="${c}" y1="${a}" y2="${b}"/>`;
  if (x.cut) return `${line("known", 0, H / 2)}<line class="end" x1="${c - 4.5}" x2="${c + 4.5}" y1="${H / 2}" y2="${H / 2}"/>`;
  if (x.found) return `${line("unknown", 0, H / 2)}${line("known", H / 2, H)}<circle cx="${c}" cy="${H / 2}" r="4"/>`;
  return line(x.known ? "known" : "unknown", 0, H);
}

function said(holds: Hold[]): string {
  if (holds.length === 0) return "They hold nothing.";
  const known = holds.filter((x) => x.known || x.found).length;
  return `They hold ${holds.length}, ${known} of them found.`;
}

const pick = (name: string, legend: string, all: number[], now: number, off: boolean): string =>
  `<fieldset><legend>${legend}</legend>${all.map((n) =>
    `<label><input type="radio" name="rb-evict-${name}" value="${n}"${n === now ? " checked" : ""}${off ? " disabled" : ""}><span>${name === "grow" ? ["never", "every hour", "", "every 3 hours"][n] : ["no time", "", "", "3 hours"][n]}</span></label>`).join("")}</fieldset>`;

export function render(state: State = start, off = false): string {
  const hours = run(state.plan, rulesOf(state));
  const end = sum(state.plan, rulesOf(state));
  const at = columns(hours);
  const heads = SHORT.map((t, i) => `<text transform="translate(${i * W + W / 2 + 4} 72) rotate(-90)">${t}</text>`).join("") +
    `<text class="new" x="${FIRST.length * W + 5}" y="72">taken since</text>`;
  let harm = 0;
  const rows = hours.map((h, i) => {
    const gone = h.holds.length === 0;
    if (h.harm) harm++;
    const cut = h.act === "C";
    const first = gone && hours[i - 1].holds.length > 0;
    return `<tr${gone ? ' class="gone"' : ""}><th scope="row">${i + 1}</th>` +
      `<td><button type="button" data-hour="${i}" class="${cut ? "cut" : "look"}" aria-label="Hour ${i + 1}: ${cut ? "cut" : "look"}. Press to change"${off || gone ? " disabled" : ""}>${cut ? "Cut" : "Look"}</button></td>` +
      `<td><svg viewBox="0 0 ${SLOTS * W} ${H}" width="${SLOTS * W}" height="${H}" role="img" aria-label="${said(h.holds)}">${h.holds.map((x) => thread(x, at.get(x.id)!)).join("")}${first ? `<text x="4" y="19">they hold nothing</text>` : ""}</svg></td>` +
      `<td class="harm${h.harm ? " more" : ""}">${gone ? "" : harm}</td></tr>`;
  }).join("");
  const outcome = end.out === null
    ? `Still in after ${HOURS} hours, with ${end.left} ${end.left === 1 ? "thing" : "things"} in hand.`
    : `Out after ${end.out} ${end.out === 1 ? "hour" : "hours"}.`;
  return `<p class="rules">Each hour goes to one thing. A <b>look</b> finds one more thing the intruder holds. A <b>cut</b> ends everything found so far, but if anything is left, they use it to take one new thing. Press an hour to change it.</p>
<div class="set">${pick("grow", "While they are in, they also take one new thing", GROW, state.grow, off)}${pick("pause", "A cut stops the harm for", PAUSE, state.pause, off)}</div>
<p class="legend"><span><svg viewBox="0 0 24 10" width="24" height="10" aria-hidden="true"><line class="unknown" x1="0" x2="24" y1="5" y2="5"/></svg> not found yet</span><span><svg viewBox="0 0 24 10" width="24" height="10" aria-hidden="true"><line class="known" x1="12" x2="24" y1="5" y2="5"/><line class="unknown" x1="0" x2="12" y1="5" y2="5"/><circle cx="12" cy="5" r="4.5"/></svg> found</span><span><svg viewBox="0 0 24 12" width="24" height="12" aria-hidden="true"><line class="known" x1="0" x2="16" y1="6" y2="6"/><line class="end" x1="16" x2="16" y1="0" y2="12"/></svg> cut</span></p>
<table><thead><tr><th scope="col" colspan="2">Hour</th><th scope="col"><svg viewBox="0 0 ${SLOTS * W} 76" width="${SLOTS * W}" height="76" role="img" aria-label="What the intruder holds, one line for each thing">${heads}</svg></th><th scope="col" class="count">hours of harm</th></tr></thead><tbody>${rows}</tbody></table>
<p class="sum" role="status"><b>${outcome}</b> Harm was done in <b>${end.harm}</b> of ${end.out === null ? `the ${HOURS}` : "them"}.</p>`;
}

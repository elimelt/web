import { FIRST, GB, HOURS, MACHINES, NEW, run, start, sum, WRECK, type Act, type Hold } from "./model.ts";

const SLOTS = 10; // the most things any plan runs into
const W = 19;
const H = 30;
const SHORT = ["laptop", "password", "session", "service key"];
const label = (id: number): string => (id < FIRST.length ? SHORT[id] : NEW[(id - FIRST.length) % NEW.length].replace("a ", ""));

/** One hour of one thread, from top to bottom. */
function thread(x: Hold): string {
  const c = x.id * W + W / 2;
  const line = (cls: string, a: number, b: number) => `<line class="${cls}" x1="${c}" x2="${c}" y1="${a}" y2="${b}"/>`;
  if (x.cut) return `${line("known", 0, H / 2)}<line class="end" x1="${c - 6}" x2="${c + 6}" y1="${H / 2}" y2="${H / 2}"/>`;
  if (x.found) return `${line("unknown", 0, H / 2)}${line("known", H / 2, H)}<circle cx="${c}" cy="${H / 2}" r="5"/>`;
  return line(x.known ? "known" : "unknown", 0, H);
}

const up = (lines: string[]): string =>
  `<th scope="col"><svg class="up" viewBox="0 0 36 80" width="36" height="80" role="img" aria-label="${lines.join(" ")} so far">${lines.map((t, i) => `<text transform="translate(${15 + i * 14} 76) rotate(-90)">${t}</text>`).join("")}</svg></th>`;

function said(holds: Hold[]): string {
  if (holds.length === 0) return "They hold nothing.";
  const known = holds.filter((x) => x.known || x.found).length;
  return `They hold ${holds.length}, ${known} of them found.`;
}

export function render(plan: Act[] = start, off = false): string {
  const hours = run(plan);
  const end = sum(plan);
  const used = Math.max(...hours.flatMap((h) => h.holds.map((x) => x.id))) + 1;
  const heads = Array.from({ length: SLOTS }, (_, i) =>
    i < used ? `<text transform="translate(${i * W + W / 2 + 4} 76) rotate(-90)"${i < FIRST.length ? "" : ' class="new"'}>${label(i)}</text>` : "").join("");
  let gb = 0;
  let machines = 0;
  const rows = hours.map((h, i) => {
    const gone = h.holds.length === 0;
    if (h.copying) gb += GB;
    if (h.wrecking) machines += WRECK;
    const cut = h.act === "C";
    const first = gone && (i === 0 || hours[i - 1].holds.length > 0);
    return `<tr${gone ? ' class="gone"' : ""}><th scope="row">${i + 1}</th>` +
      `<td><button type="button" data-hour="${i}" class="${cut ? "cut" : "look"}" aria-label="Hour ${i + 1}: ${cut ? "cut" : "look"}. Press to change"${off || gone ? " disabled" : ""}>${cut ? "Cut" : "Look"}</button></td>` +
      `<td><svg viewBox="0 0 ${SLOTS * W} ${H}" width="${SLOTS * W}" height="${H}" role="img" aria-label="${said(h.holds)}">${h.holds.map(thread).join("")}${first ? `<text x="4" y="20">they hold nothing</text>` : ""}</svg></td>` +
      `<td class="gb${h.copying ? " more" : ""}">${gone ? "" : gb}</td><td class="pc${h.wrecking ? " more" : ""}">${gone ? "" : machines}</td></tr>`;
  }).join("");
  const outcome = end.out === null
    ? `Still in after ${HOURS} hours, with ${end.left} ${end.left === 1 ? "thing" : "things"} in hand.`
    : `Out after ${end.out} hours.`;
  return `<p class="rules">Each hour goes to one thing. A <b>look</b> finds one more thing the intruder holds. A <b>cut</b> ends everything found so far, but if anything is left, they use it to take one new thing. It also stops any wrecking for three hours. Press an hour to change it.</p>
<p class="legend"><span><svg viewBox="0 0 24 10" width="24" height="10" aria-hidden="true"><line class="unknown" x1="0" x2="24" y1="5" y2="5"/></svg> not found yet</span><span><svg viewBox="0 0 24 10" width="24" height="10" aria-hidden="true"><line class="known" x1="12" x2="24" y1="5" y2="5"/><line class="unknown" x1="0" x2="12" y1="5" y2="5"/><circle cx="12" cy="5" r="4.5"/></svg> found</span><span><svg viewBox="0 0 24 12" width="24" height="12" aria-hidden="true"><line class="known" x1="0" x2="16" y1="6" y2="6"/><line class="end" x1="16" x2="16" y1="0" y2="12"/></svg> cut</span></p>
<table><thead><tr><th scope="col" colspan="2">Hour</th><th scope="col"><svg viewBox="0 0 ${SLOTS * W} 80" width="${SLOTS * W}" height="80" role="img" aria-label="What the intruder holds, one line for each thing">${heads}</svg></th>${up(["GB", "copied"])}${up(["machines", "wrecked"])}</tr></thead><tbody>${rows}</tbody></table>
<p class="sum" role="status"><b>${outcome}</b> An intruder who copies files has got <b>${end.gb} GB</b> by then. One who wrecks machines has wrecked <b>${end.machines} of ${MACHINES}</b>.</p>`;
}

// Markup for the price figure: one row for each way of choosing a password, on
// one axis of time. The ring is a plain fast hash, the dot the chosen storage.

import { CHOICES, MOST, WAYS, YEAR, bytes, copiesWords, cost, half, memory, oneIn, place, price, time, type Way } from "./model.ts";

export interface State { way: Way; power: number }
export const START: State = { way: "scrypt", power: 3 };

const pc = (x: number): string => `${(x * 100).toFixed(2)}%`;
const raise = (s: string): string => s.replace(/10\^(\d+)/, "10<sup>$1</sup>");
const TICKS: [number, string][] = [[1, "1 s"], [86400, "1 day"], [YEAR, "1 year"], [YEAR * 1e3, "1,000"], [YEAR * 1e6, "1 million"], [YEAR * 1e10, "10 billion"]];

export function rowsHtml(s: State): string {
  const copies = 10 ** s.power;
  return CHOICES.map((c) => {
    const slow = half(s.way, c.many, copies);
    const ring = place(half("sha256", c.many, copies));
    const dot = place(slow);
    const soon = slow < YEAR;
    const link = s.way === "sha256" ? "" : `<i class="gp-link" style="left:${pc(ring.at)};width:${pc(dot.at - ring.at)}"></i>${ring.off ? "" : `<i class="gp-ring" style="left:${pc(ring.at)}"></i>`}`;
    return `<li><span class="gp-name">${c.name}<small>1 in ${raise(oneIn(c.many))} at a login page</small></span><span class="gp-track" aria-hidden="true"><i class="gp-soon" style="width:${pc(place(YEAR).at)}"></i>${link}<i class="gp-dot${soon ? " gp-red" : ""}${dot.off ? ` gp-${dot.off}` : ""}" style="left:${pc(dot.at)}"></i></span><b class="gp-time${soon ? " gp-red" : ""}">${raise(time(slow))}</b></li>`;
  }).join("");
}

export function footHtml(s: State): string {
  const { seconds, memory: each } = price(s.way);
  const copies = 10 ** s.power;
  const server = `Each login costs the server the same ${cost(seconds)} on one core${each ? `, and ${bytes(each)} of memory` : ""}.`;
  if (copies === 1) return server;
  return `${server} ${each ? `${copiesWords(s.power)} guesses at once need ${bytes(memory(s.way, copies))}.` : "Guesses need next to no memory."}`;
}

export function render(): string {
  const ways = WAYS.map((w) => `<label><input type="radio" name="gp-way" value="${w.id}"${w.id === START.way ? " checked" : ""} disabled><span>${w.name}<small>${cost(price(w.id).seconds)} a guess</small></span></label>`).join("");
  const ticks = TICKS.map(([s, words]) => `<i style="left:${pc(place(s).at)}">${words}</i>`).join("");
  return `<fieldset class="gp-ways"><legend>How the password was stored</legend><div>${ways}</div></fieldset>
<label class="gp-copies"><span>Copies of our core guessing at once: <output data-part="copies">${copiesWords(START.power)}</output></span><input type="range" name="power" min="0" max="${MOST}" step="1" value="${START.power}" aria-valuetext="${copiesWords(START.power)}" disabled></label>
<p class="gp-head"><span>How it was chosen</span><span>Time to try half of all possibilities</span></p>
<ol class="gp-rows" data-part="rows">${rowsHtml(START)}</ol>
<p class="gp-axis" aria-hidden="true"><span>${ticks}</span></p>
<p class="gp-foot" data-part="foot">${footHtml(START)}</p>
<p class="gp-note">Ring: the same guesses against SHA-256. Shaded: within a year. The axis grows by powers of ten. At a login page: the chance that 100 tries find it.</p>`;
}

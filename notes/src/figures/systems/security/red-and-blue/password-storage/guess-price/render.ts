// Markup for the guessing cost figure: one row for each kind of password, on
// one axis of time. The ring is a plain fast hash, the dot the chosen storage.

import { CHOICES, MOST, WAYS, YEAR, bytes, cardsWords, cost, half, oneIn, place, price, time, type Way } from "./model.ts";

export interface State { way: Way; power: number }
export const START: State = { way: "argon2id", power: 0 };

const pc = (x: number): string => `${(x * 100).toFixed(2)}%`;
const raise = (s: string): string => s.replace(/10\^(\d+)/, "10<sup>$1</sup>");
const TICKS: [number, string][] = [[1e-6, "1 µs"], [1, "1 s"], [86400, "1 day"], [YEAR * 100, "100 years"], [YEAR * 1e9, "10<sup>9</sup> years"]];

export function rowsHtml(s: State): string {
  const cards = 10 ** s.power;
  return CHOICES.map((c) => {
    const taken = half(s.way, c.many, cards);
    const ring = place(half("sha256", c.many, cards));
    const dot = place(taken);
    const soon = taken < YEAR;
    const link = s.way === "sha256" ? "" : `<i class="gp-link" style="left:${pc(ring.at)};width:${pc(dot.at - ring.at)}"></i>${ring.off ? "" : `<i class="gp-ring" style="left:${pc(ring.at)}"></i>`}`;
    const mark = dot.off ? `<i class="gp-beyond gp-${dot.off}${soon ? " gp-red" : ""}">${dot.off === "left" ? "←" : "→"}</i>` : `<i class="gp-dot${soon ? " gp-red" : ""}" style="left:${pc(dot.at)}"></i>`;
    return `<li><span class="gp-name">${c.name}<small>online, 100 tries: 1 in ${raise(oneIn(c.many))}</small></span><span class="gp-track" aria-hidden="true"><i class="gp-soon" style="width:${pc(place(YEAR).at)}"></i>${link}${mark}</span><b class="gp-time${soon ? " gp-red" : ""}">${raise(time(taken))}</b></li>`;
  }).join("");
}

export function footHtml(s: State): string {
  const { seconds, memory } = price(s.way);
  return `Attacker: ${s.way === "sha256" ? "about 10 billion" : "about 10,000"} guesses a second on each card. Server: ${cost(seconds)} on one core${memory ? ` and ${bytes(memory)} of memory` : ""} for each login.`;
}

export function render(): string {
  const ways = WAYS.map((w) => `<label><input type="radio" name="gp-way" value="${w.id}"${w.id === START.way ? " checked" : ""} disabled><span>${w.name}<small>${cost(price(w.id).seconds)} a login</small></span></label>`).join("");
  const ticks = TICKS.map(([s, words]) => `<i style="left:${pc(place(s).at)}">${words}</i>`).join("");
  return `<fieldset class="gp-ways"><legend>Storage function</legend><div>${ways}</div></fieldset>
<label class="gp-cards"><span>Attacker's hardware: <output data-part="cards">${cardsWords(START.power)}</output></span><input type="range" name="power" min="0" max="${MOST}" step="1" value="${START.power}" aria-valuetext="${cardsWords(START.power)}" disabled></label>
<p class="gp-head"><span>How the password was chosen</span><span>Time to try half of all possibilities</span></p>
<ol class="gp-rows" data-part="rows">${rowsHtml(START)}</ol>
<p class="gp-axis" aria-hidden="true"><span>${ticks}</span></p>
<p class="gp-foot" data-part="foot">${footHtml(START)}</p>
<p class="gp-note">Dot: the selected function. Ring: the same password stored with SHA-256. Shaded: less than one year. Arrow: beyond the end of the logarithmic axis. Online: the chance that 100 tries at a login page find the password. Card speeds are round numbers; login costs are measured.</p>`;
}

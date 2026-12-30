import { date, deletable, GUARDS, KEEPS, kept, OLDEST, run, says, short, WEEKS, words, type Guard, type Keep, type State } from "./model.ts";

const KEEP: Record<Keep, string> = { nights: "every night, for 14 days", weeks: "and each Sunday, for 8 weeks", months: "and one Sunday a month, for half a year" };
const GUARD: Record<Guard, string> = {
  none: "any administrator",
  lock30: "nobody for 30 days, then any administrator",
  safe: "any administrator, but each Sunday’s own disk is in a safe",
  lock: "nobody, until the copy’s time is up",
};

const C = 12;
const pc = (n: number, of: number) => `${((n / of) * 100).toFixed(2)}%`;

/** The mark of one day at the middle of its cell, by its class. */
function mark(cls: string, x: number, y: number): string {
  if (!cls) return `<circle class="none" cx="${x}" cy="${y}" r="1.2"/>`;
  const box = `<rect class="${cls}" x="${x - 4.25}" y="${y - 4.25}" width="8.5" height="8.5" rx="1"/>`;
  if (cls === "clean") return box;
  const line = cls === "gone" ? `M${x - 4.25} ${y - 4.25}l8.5 8.5m0 -8.5l-8.5 8.5` : `M${x - 4.25} ${y}l4.25 -4.25M${x - 4.25} ${y + 4.25}l8.5 -8.5M${x} ${y + 4.25}l4.25 -4.25`;
  return `${box}<path class="${cls}" d="${line}"/>`;
}

export function calendar(s: State): string {
  const o = run(s);
  const months: string[] = [];
  const under: string[] = [];
  const marks: string[] = [];
  const over: string[] = [];
  const hits: string[] = [];
  let at = -9;
  for (let age = OLDEST; age >= 0; age--) {
    const [w, d] = [Math.floor((OLDEST - age) / 7), (OLDEST - age) % 7];
    const day = date(age);
    if (day.getUTCDate() === 1 && w - at > 1 && w < WEEKS - 1) {
      months.push(`<span style="left:${pc(w, WEEKS)}">${day.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" }).slice(0, 3)}</span>`);
      at = w;
    }
    const [x, y] = [w * C, d * C];
    if (age <= s.stay) under.push(`<rect class="in" x="${x}" y="${y}" width="${C}" height="${C}"/>`);
    const cls = !kept(age, s.keep) ? "" : deletable(age, s.guard) ? "gone" : age > s.stay ? "clean" : "doubt";
    marks.push(age ? mark(cls, x + C / 2, y + C / 2) : `<circle class="now" cx="${x + C / 2}" cy="${y + C / 2}" r="3.6"/>`);
    if (age === s.stay) over.push(`<rect class="entry" x="${x + 0.75}" y="${y + 0.75}" width="${C - 1.5}" height="${C - 1.5}"/>`);
    if (age === o.last) over.push(`<rect class="last" x="${x}" y="${y}" width="${C}" height="${C}" rx="1.5"/>`);
    hits.push(`<rect class="hit" data-age="${age}" x="${x}" y="${y}" width="${C}" height="${C}">${cls ? `<title>${words(age)}</title>` : ""}</rect>`);
  }
  const w = Math.floor((OLDEST - s.stay) / 7);
  const first = w < WEEKS / 2 ? `left:${pc(w, WEEKS)}` : `right:${pc(WEEKS - 1 - w, WEEKS)}`;
  return `<div class="cal" aria-hidden="true"><div class="months">${months.join("")}</div><div class="names"><span>Mon</span><span>Sun</span></div><svg viewBox="-1 -1 ${WEEKS * C + 2} ${7 * C + 2}">${under.join("")}${marks.join("")}${over.join("")}${hits.join("")}</svg><div class="first"><span style="${first}">first day inside: ${short(s.stay)}</span></div></div>`;
}

const sample = (cls: string) => `<svg viewBox="0 0 10 10" width="13" height="13">${mark(cls, 5, 5)}</svg>`;

export function verdict(s: State): string {
  const w = says(s);
  return `<b class="${w.ok ? "ok" : "bad"}">${w.head}</b> ${w.tail}`;
}

export const stay = (n: number): string => (n === 0 ? "less than a day" : n === 1 ? "1 day" : `${n} days`);

const choice = (key: "keep" | "guard", value: string, now: string, text: string, dis: string) =>
  `<button type="button" class="opt" data-${key}="${value}" aria-pressed="${value === now}"${dis}>${text}</button>`;

export function render(s: State, off = false): string {
  const dis = off ? " disabled" : "";
  return `<p class="says" role="status" data-part="verdict">${verdict(s)}</p>
<div data-part="calendar">${calendar(s)}</div>
<p class="signs" aria-hidden="true"><span>${sample("clean")}older than the intruder</span><span>${sample("doubt")}made with the intruder inside</span><span>${sample("gone")}deleted by the intruder</span><span><svg viewBox="0 0 10 10" width="13" height="13"><circle class="none" cx="5" cy="5" r="1.8"/></svg>copy thrown away by the rule</span><span><svg viewBox="0 0 10 10" width="13" height="13"><circle class="now" cx="5" cy="5" r="3.6"/></svg>noticed</span></p>
<label class="stay"><span>Unnoticed for <output data-part="days">${stay(s.stay)}</output></span><input type="range" name="stay" min="0" max="${OLDEST - 1}" value="${s.stay}"${dis}></label>
<div class="row" role="group" aria-label="Copies are kept"><span>Copies are kept</span><div>${KEEPS.map((k) => choice("keep", k, s.keep, KEEP[k], dis)).join("")}</div></div>
<div class="row" role="group" aria-label="Who can delete them"><span>Who can delete them</span><div>${GUARDS.map((g) => choice("guard", g, s.guard, GUARD[g], dis)).join("")}</div></div>`;
}

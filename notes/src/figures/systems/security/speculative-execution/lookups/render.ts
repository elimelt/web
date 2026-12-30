// Rows are lookups, the line across is time in trips to memory. A hatched entry was read before its check was decided.

import { COUNT, guesses, schedule, total, type Fix } from "./model.ts";

/** Nanoseconds a lookup, medians of five runs (checks.jsonl). The test compares them with the file. */
export const MEASURED = {
  near: { none: 1.61, mask: 2.59, fence: 10.11 },
  far: { none: 14.82, mask: 19.19, fence: 209.55 },
  chain: { none: 16.35, mask: 201.08, fence: 225.72 },
};

const W = 480;
const X0 = 62;
const TRIP = 86;
const ROW = 30;
const TOP = 12;
const H = TOP + COUNT * ROW + 24;
const x = (t: number) => Math.round((X0 + t * TRIP) * 10) / 10;

export function drawing(fix: Fix, linked: boolean): string {
  const all = schedule(fix, linked);
  const end = total(all);
  const base = TOP + COUNT * ROW;
  const grid = [0, 1, 2, 3, 4]
    .map((t) => `<line class="sl-grid" x1="${x(t)}" x2="${x(t)}" y1="${TOP - 6}" y2="${base}"/><text x="${x(t)}" y="${base + 16}" text-anchor="middle">${t}${t === 4 ? " trips" : ""}</text>`)
    .join("");
  const rows = all
    .map((l, k) => {
      const y = TOP + k * ROW;
      const mark = l.early ? "sl-early" : "sl-late";
      return `<text x="0" y="${y + 15}">lookup ${k + 1}</text>
<rect class="sl-size" x="${x(l.asked)}" y="${y + 6}" width="${TRIP}" height="9" rx="2"/>
<line class="sl-check" x1="${x(l.decided)}" x2="${x(l.decided)}" y1="${y + 1}" y2="${y + 20}"/>
<rect class="${mark}" x="${x(l.from)}" y="${y + 1}" width="${Math.round((l.to - l.from) * TRIP * 10) / 10}" height="19" rx="2"/>`;
    })
    .join("\n");
  return `<defs><pattern id="sl-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect class="sl-under" width="5" height="5"/><line class="sl-stripe" x1="1.2" x2="1.2" y1="0" y2="5"/></pattern></defs>
${grid}<rect class="sl-rest" x="${x(end)}" y="${TOP - 6}" width="${Math.max(0, W - x(end))}" height="${base - TOP + 6}"/>
${rows}<line class="sl-end" x1="${x(end)}" x2="${x(end)}" y1="${TOP - 6}" y2="${base}"/>`;
}

const ns = (v: number) => `${v < 10 ? v : Math.round(v)} ns`;
const words = ["No entry is", "One entry is", "Two entries are", "Three entries are", "All four entries are"];

export function say(fix: Fix, linked: boolean): string {
  const all = schedule(fix, linked);
  const end = total(all);
  const trips = Math.floor(end);
  const count = ["no trips", "one trip", "two trips", "three trips", "four trips"][trips];
  const more = end > trips ? " and a little more" : "";
  return `<b>${words[guesses(all)]} read on a guess.</b> The four lookups take the time of ${count} to memory${more}. Measured over millions of lookups: ${ns(MEASURED[linked ? "chain" : "far"][fix])} each.`;
}

const plain = (s: string) => s.replace(/<[^>]+>/g, "");
export const label = (fix: Fix, linked: boolean) => `Four lookups in time. ${plain(say(fix, linked))}`;

const NAMES: [Fix, string][] = [["none", "nothing"], ["mask", "a mask"], ["fence", "a fence"]];

export function render(): string {
  const radios = NAMES.map(([v, name]) => `<label><input type="radio" name="fix" value="${v}"${v === "none" ? " checked" : ""} disabled>${name}</label>`).join("");
  return `<fieldset class="sl-fix"><legend>After the check comes</legend>${radios}</fieldset>
<label class="sl-link"><input type="checkbox" name="linked" disabled>each entry says which table comes next</label>
<svg viewBox="0 0 ${W} ${H}" data-part="drawing" role="img" aria-label="${label("none", false)}">${drawing("none", false)}</svg>
<p class="sl-key"><span><i class="sl-k-size"></i>the size is on its way</span><span><i class="sl-k-check"></i>check decided</span><span><i class="sl-k-early"></i>entry read on a guess</span><span><i class="sl-k-late"></i>entry read after the check</span></p>
<p class="sl-say" data-part="say" aria-live="polite">${say("none", false)}</p>`;
}

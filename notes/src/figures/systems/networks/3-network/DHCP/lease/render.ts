// Markup of the lease staircase. Everything is placed in per cent of 48 hours,
// so that it fits any width.

import { DAY, HOUR, RANGE, T1, T2, hours, play, verdict, OPENING, type State } from "./model.ts";

const at = (t: number) => `${+((100 * t) / RANGE).toFixed(3)}%`;
const wide = (from: number, to: number) => `left:${at(from)};width:${at(to - from)}`;

/** Rows are drawn for as many leases as fit in 48 hours. */
const ROWS = 4;

export function stairsHtml(s: State): string {
  const run = play(s);
  const rows = Array.from({ length: ROWS }, (_, i) => {
    const l = run.leases[i];
    if (!l) return `<div class="dl-row"></div>`;
    const full = Math.min(l.start + DAY, RANGE);
    const tries = run.tries
      .filter((t) => t.lease === i)
      .map((t) =>
        t.by
          ? `<i class="dl-yes" style="left:${at(t.t)}"></i>`
          : `<i class="dl-no" style="left:${at(t.t)}"></i>`,
      )
      .join("");
    // The marks of the first lease are named; the later ones look the same.
    const marks = [T1, T2].map((m) => l.start + m * DAY).filter((t) => t < RANGE);
    // A lease that ran out ends in a red bar, also where the next one starts at
    // the same moment. The label goes where the row is free.
    const gap = l.ran === "out" ? run.gaps.find(([from]) => from === l.end) : undefined;
    const lost = gap ? `<div class="dl-gap" style="${wide(...gap)}"><span class="dl-lost-at">address lost</span></div>` : "";
    return `<div class="dl-row"><b class="dl-lease" style="${wide(l.start, l.end)}"></b>${full > l.end ? `<b class="dl-spare" style="${wide(l.end, full)}"></b>` : ""}${marks.map((t) => `<i class="dl-mark" style="left:${at(t)}"></i>`).join("")}${tries}${lost}</div>`;
  });
  return `<div class="dl-away" style="${wide(s.from, s.to)}"></div>${rows.join("")}`;
}

/** Keeps a number on one line with its unit. */
const tied = (text: string): string => text.replace(/(\d) (h|min)\b/g, "$1\u00a0$2");

export function verdictHtml(s: State): string {
  const v = verdict(s);
  return tied(`<b class="${v.lost ? "dl-lost" : "dl-kept"}">${v.head}</b> ${v.why}`);
}

export const bestText = (best: number | null): string => (best === null ? "Shortest outage that took it away: none yet." : `Shortest outage that took it away: ${hours(best)}.`);

const slider = (part: "from" | "to" | "all", label: string, s: State) => {
  const now = part === "to" ? s.to : s.from;
  return `<button type="button" class="dl-grab dl-${part}" data-drag="${part}" role="slider" aria-label="${label}" aria-valuemin="0" aria-valuemax="48" aria-valuenow="${now / HOUR}" aria-valuetext="down from ${hours(s.from)} to ${hours(s.to)}" disabled></button>`;
};

export function render(s: State = OPENING): string {
  const ticks = [0, 12, 24, 36, 48].map((h) => `<span class="dl-at" style="left:${at(h * HOUR)}">${h} h</span>`).join("");
  return `<div class="dl-name">Server <span class="dl-down">down <span data-part="long">${hours(s.to - s.from)}</span></span></div>
<div class="dl-server" data-part="lane"><div class="dl-band" data-part="band" style="${wide(s.from, s.to)}">${slider("all", "Move the outage", s)}${slider("from", "Outage begins", s)}${slider("to", "Outage ends", s)}</div></div>
<div class="dl-name dl-host">Laptop</div>
<div class="dl-pct" aria-hidden="true"><span class="dl-at" style="left:${at(T1 * DAY)}">50%</span><span class="dl-at" style="left:${at(T2 * DAY)}">87.5%</span></div>
<div class="dl-stairs" data-part="stairs" aria-hidden="true">${stairsHtml(s)}</div>
<div class="dl-axis" aria-hidden="true">${ticks}</div>
<p class="dl-said" data-part="said" aria-live="polite">${verdictHtml(s)}</p>
<div class="dl-foot"><label class="dl-second"><input type="checkbox" name="second"${s.second ? " checked" : ""} disabled> A second server can extend the lease</label><span class="dl-best" data-part="best">${bestText(null)}</span></div>
<p class="dl-key">Blue: the laptop may use the address. Red line: a Request that nobody answers. Green dot: a Request that renews the lease for 24 hours. Dashed: what was left of the old one.</p>`;
}

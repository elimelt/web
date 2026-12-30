// The seat chart: one row for each seat, one bar for each request in it, and
// beside it what the same rule makes of the whole trace.

import data from "./data.json" with { type: "json" };
import { nameOf, serve, type Rule, type Stay } from "./model.ts";

export const SEATS = [4, 16, 64] as const;
export const SECONDS = 120;
/** Served a little past the edge, so the batch that runs over it has its longest answer marked too. */
export const SERVED = 160;
/** What the remaining lines do with the slots. The code calls them seats, as serve.py does. */
const STATE = {
  printed: "Finished requests stay until the longest answer is done.",
  join: "No change: no slot is free until the whole batch is done.",
  leave: "Finished requests leave, and their slots stay empty.",
  both: "A freed slot is filled before the next pass.",
};
/** Drawing units: ten to a second across, 256 for all the seats together. */
const W = SECONDS * 10;
const H = 256;

const x = (seconds: number): number => Math.min(W, seconds * 10);

function bars(stays: Stay[], seats: number): string {
  const row = H / seats;
  const thick = row - (row > 10 ? 3 : 1);
  const paths: Record<"over" | "write" | "last", string[]> = { over: [], write: [], last: [] };
  const bar = (from: number, to: number, seat: number) => `M${from.toFixed(1)} ${seat * row}h${(to - from).toFixed(1)}v${thick}h-${(to - from).toFixed(1)}z`;
  for (const s of stays) {
    const [from, done, out] = [x(s.from), x(s.done), x(s.out)];
    // A sliver of paper separates an answer from the next one in its seat.
    if (done > from + 2) paths[s.last ? "last" : "write"].push(bar(from, done - (s.out === s.done ? 2 : 0), s.seat));
    if (out > done + 2) paths.over.push(bar(done, out - 2, s.seat));
  }
  return (["over", "write", "last"] as const).map((c) => `<path class="sm-${c}" d="${paths[c].join("")}"/>`).join("");
}

export function chartHtml(rule: Rule, seats: number): string {
  const { stays } = serve(data.answers, seats, rule, data.ms, SERVED);
  const name = nameOf(rule);
  const [used, rate] = data.whole[`${seats} ${name}` as keyof typeof data.whole];
  const share = Math.round(used * 100);
  return `<p class="sm-score"><span><b>${share}%</b> of slots writing</span><span><b>${Math.round(rate).toLocaleString("en-US")}</b> tokens per second, without prompts</span></p>
<p class="sm-state">${STATE[name]}</p>
<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${seats} slots over two minutes. ${share}% of the slots are writing, averaged over all passes.">${bars(stays, seats)}</svg>
<div class="sm-axis" aria-hidden="true">${[0, 30, 60, 90, 120].map((s) => `<span>${s}${s === 120 ? " s" : ""}</span>`).join("")}</div>`;
}

export function render(): string {
  const radios = SEATS.map((n) => `<label><input type="radio" name="seats" value="${n}" disabled${n === 64 ? " checked" : ""}> ${n}</label>`).join("");
  return `<div class="sm-live" data-part="chart" aria-live="polite">${chartHtml({ join: false, leave: false }, 64)}</div>
<div class="sm-foot"><p class="sm-key"><span><i class="sm-write"></i>writing</span> <span><i class="sm-last"></i>longest answer of a batch</span> <span><i class="sm-over"></i>finished, still computed</span></p><fieldset class="sm-seats"><legend>Slots</legend>${radios}</fieldset></div>`;
}

// Markup of the cutting figure: the row of scores with its cuts, each piece's
// share of the weight, and the output put together in two ways.

import { load, pieces, run, type Row, type RowData } from "./model.ts";

export const START = [64, 128, 192];
export const MOST = 7;
/** One vertical scale for every state. */
const LOW = -13;
const HIGH = 17;
export const REACH = 2.65;

export const rowOf = (d: unknown): Row => load(d as RowData);

const n2 = (x: number): string => String(Math.round(x * 100) / 100);
const top = (s: number): number => 100 - ((s - LOW) / (HIGH - LOW)) * 100;

/** Bars of the given keys, as one path in a box of `keys` by 100. */
export const bars = (scores: number[], keys: number[]): string => keys.map((k) => `M${k} 100V${n2(top(scores[k]))}h1V100z`).join("");

export function stripHtml(row: Row, cuts: number[], dealt: boolean): string {
  const tone: number[][] = [[], []];
  pieces(row.keys, cuts, dealt).forEach((keys, i) => tone[i % 2].push(...keys));
  return `<svg viewBox="0 0 ${row.keys} 100" preserveAspectRatio="none" aria-hidden="true"><path class="ak-tone0" d="${bars(row.scores, tone[0])}"/><path class="ak-tone1" d="${bars(row.scores, tone[1])}"/></svg>`;
}

const pct = (x: number): string => {
  const p = 100 * x;
  return p > 99.5 ? "over 99%" : p >= 10 ? `${p.toFixed(0)}%` : p >= 0.05 ? `${p.toFixed(1)}%` : "<0.1%";
};

const which = (keys: number[], dealt: boolean): string => (dealt ? `keys ${keys[0] + 1}, ${keys[1] + 1}, …` : keys.length === 1 ? `key ${keys[0] + 1}` : `keys ${keys[0] + 1}–${keys.at(-1)! + 1}`);

/** Names the heaviest piece. Short enough for one line on a phone. */
export function shareLabel(n: number, cuts: number[], share: number[], dealt: boolean): string {
  const at = share.indexOf(Math.max(...share));
  return `Share of the weight. Heaviest: ${which(pieces(n, cuts, dealt)[at], dealt)}, ${pct(share[at])}`;
}

export function sharesHtml(n: number, cuts: number[], share: number[], dealt: boolean): string {
  const all = pieces(n, cuts, dealt);
  const top = share.indexOf(Math.max(...share));
  // A narrow piece has no room for its number. The heaviest one keeps it all
  // the same, and a neighbor that would be in the way gives up its own.
  const slim = !dealt && all[top].length < n / 9;
  const role = (i: number): string => (!slim ? "" : i === top ? (i === 0 ? "ak-top ak-first" : i === all.length - 1 ? "ak-top ak-last" : "ak-top") : Math.abs(i - top) === 1 && all[i].length < n / 4 ? "ak-mute" : "");
  return all
    .map((keys, i) => {
      const name = which(keys, dealt);
      return `<li class="${role(i)}" style="flex-grow:${dealt ? 1 : keys.length}" title="${name}: ${pct(share[i])}"><b>${pct(share[i])}</b><span>${name}</span></li>`;
    })
    .join("");
}

/** Bars from the zero line, and a tick where the right output is. */
export function outputHtml(out: number[], ref: number[]): string {
  const y = (v: number): string => n2(50 - (50 * v) / REACH);
  const fill = out.map((v, i) => `M${n2(i + 0.12)} 50V${y(v)}h.76V50z`).join("");
  const ticks = ref.map((v, i) => `M${i} ${y(v)}h1`).join("");
  return `<svg viewBox="0 0 ${out.length} 100" preserveAspectRatio="none" aria-hidden="true"><path class="ak-zero" d="M0 50H${out.length}"/><path class="ak-fill" d="${fill}"/><path class="ak-exact" d="${ticks}"/></svg>`;
}

/** How far off an output is, in words. */
export const offText = (x: number): string => (x < 1e-9 ? `right to ${Math.min(15, Math.floor(-Math.log10(x || 1e-16)))} digits` : `off by ${(100 * x).toFixed(0)}%`);

export const cutLabel = (cuts: number[], i: number): string => `Cut ${i + 1} of ${cuts.length}`;

export const handleHtml = (cuts: number[], n: number, live: boolean): string =>
  cuts.map((c, i) => `<span class="ak-cut" data-cut="${i}" role="slider" aria-label="${cutLabel(cuts, i)}" aria-valuemin="1" aria-valuemax="${n - 1}" aria-valuenow="${c}" aria-valuetext="after key ${c}"${live ? ' tabindex="0"' : ""} style="left:${(100 * c) / n}%"></span>`).join("");

export function render(data: unknown): string {
  const row = rowOf(data);
  const o = run(row, START);
  return `<p class="ak-label">Scores of 256 keys for one query, from −12 to 16. One point more means 2.7 times the weight.</p>
<div class="ak-strip" data-part="strip"><div data-part="bars">${stripHtml(row, START, false)}</div><div data-part="cuts">${handleHtml(START, row.keys, false)}</div></div>
<p class="ak-label ak-sub" data-part="heaviest">${shareLabel(row.keys, START, o.share, false)}</p>
<ol class="ak-shares" data-part="shares">${sharesHtml(row.keys, START, o.share, false)}</ol>
<div class="ak-controls"><button type="button" name="less" disabled>Remove a cut</button><button type="button" name="more" disabled>Add a cut</button><label><input type="checkbox" name="deal" disabled> deal the keys out in turn</label></div>
<div class="ak-out ak-plain"><p><span>Plain mean of the pieces’ outputs</span> <b data-part="plain-off">${offText(o.plainOff)}</b></p><div data-part="plain">${outputHtml(o.plain, row.ref)}</div></div>
<div class="ak-out ak-merged"><p><span>Merged by weight</span> <b data-part="merged-off">${offText(o.mergedOff)}</b></p><div data-part="merged">${outputHtml(o.merged, row.ref)}</div></div>
<p class="ak-foot">Bars are the 64 numbers of the output, and the short lines are the right values. The error is the length of the difference over the length of the right output.</p>`;
}

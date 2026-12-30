// Markup of the lunch figure. Memory stands on a line, gcc's pages at the
// bottom of it; the pages gcc has lost hang below the line.

import { count } from "#lib/format.ts";
import { DEEPEST, FRAMES, LAST, RULES, jobReads, jobWaits, steps, type Rule } from "./model.ts";

const TALL = FRAMES + DEEPEST;
export const FLOOR = (FRAMES / TALL) * 100;

/** Upper and lower edge of a band at every step, in frames above the floor. */
type Edge = (k: number) => [number, number];

function bands(rule: Rule): [string, Edge][] {
  const s = steps(rule);
  return [
    ["use", (k) => [0, s[k][0]]],
    ["wait", (k) => [s[k][0], s[k][0] + s[k][1]]],
    ["job", (k) => [s[k][0] + s[k][1], FRAMES - s[k][5]]],
    ["lost", (k) => [-s[k][2], 0]],
  ];
}

export function areas(rule: Rule): string {
  const ks = Array.from({ length: LAST + 1 }, (_, k) => k);
  const at = (k: number, v: number) => `${((k / LAST) * 100).toFixed(2)},${(((FRAMES - v) / TALL) * 100).toFixed(2)}`;
  return bands(rule)
    .map(([name, edge]) => `<path class="lb-${name}" d="M${ks.map((k) => at(k, edge(k)[1])).join("L")}L${ks.reverse().map((k) => at(k, edge(k)[0])).join("L")}Z"/>`)
    .join("");
}

export function bill(rule: Rule, k: number): string {
  const [use, wait, lost] = steps(rule)[k];
  const row = (cls: string, n: number, what: string, cost: string) =>
    `<li><i class="lb-${cls}"></i><b>${count(n)}</b><span>${what}</span><span class="lb-cost">${cost}</span></li>`;
  return row("use", use, "in the working set", "no fault") + row("wait", wait, "on the standby or modified list", "soft fault") + row("lost", lost, "frame reused by xz", "disk read");
}

export const when = (k: number): string => (k === 0 ? "before xz starts" : `after ${k} million accesses by xz`);

export const reads = (rule: Rule): string => {
  const waits = jobWaits(rule);
  return `${waits ? `Up to ${count(waits)} of xz’s own pages are on the lists at a time.` : "None of xz’s own pages is on the lists after any step."} Over its whole run, xz reads ${count(jobReads(rule))} pages back from disk.`;
};

export function render(): string {
  const rule = RULES[0].id;
  const radios = RULES.map((r, i) => `<label><input type="radio" name="lb-rule" value="${r.id}"${i ? "" : " checked"} disabled> ${r.label}</label>`).join("");
  return `<fieldset class="lb-rules"><legend>Trimming and reuse order</legend>${radios}</fieldset>
<div class="lb-plot" data-part="plot" style="--floor:${FLOOR.toFixed(2)}%">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><g data-part="areas">${areas(rule)}</g></svg>
<span class="lb-name lb-at-gcc">gcc</span><span class="lb-name lb-at-xz">xz</span><span class="lb-name lb-at-disk">gcc’s pages, only on disk</span>
<span class="lb-line" data-part="line" style="left:100%"></span>
</div>
<label class="lb-when"><input type="range" name="when" min="0" max="${LAST}" value="${LAST}" aria-label="How long gcc is idle" aria-valuetext="${when(LAST)}" disabled></label>
<div class="lb-axis"><span>0</span><span>memory accesses by xz while gcc is idle, in millions</span><span>${LAST}</span></div>
<p class="lb-head" data-part="head">gcc’s 3,640 pages, <b>${when(LAST)}</b></p>
<ul class="lb-bill" data-part="bill" aria-live="polite">${bill(rule, LAST)}</ul>
<p class="lb-foot"><span data-part="reads">${reads(rule)}</span> Simulated: 16 MiB, page traces of the two Linux programs.</p>`;
}

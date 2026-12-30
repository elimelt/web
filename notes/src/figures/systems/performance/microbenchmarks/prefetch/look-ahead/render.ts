import type { Data, Point } from "./data.ts";
import json from "./data.json" with { type: "json" };

export const data = json as unknown as Data;
export const AHEAD = [0, 1, 2, 4, 8, 16, 32];
const ROUNDS = [0, 4, 16, 64];
const PLACES = 98;
const SPAN = 280; // ns, one scale for every setting
const n1 = (x: number) => x.toFixed(1);

export const name = (ahead: number) => (ahead ? `${ahead} ahead` : "none");

/** What stops the core at this setting, in one sentence. */
export function said(work: number, ahead: number): string {
  const m = data.model[`${work},${ahead}`];
  const full = m.places.reduce((sum, [, n]) => sum + n, 0) >= PLACES;
  const lines = m.underWay === 1 ? "1 line is" : `${m.underWay} lines are`;
  if (m.underWay === 16) return `<b>16 lines are under way</b>, all that the core can track at once.`;
  if (!full) return `<b>${lines} under way.</b> The next element's line has arrived before it is needed.`;
  return `<b>${lines} under way.</b> The scheduler is full${ahead ? "" : ", so the core can't reach later loads"}.`;
}

/** The scheduler's places, one cell each: "a" and "b" take turns from element to element. */
export function cells(work: number, ahead: number): { tone: string; label: string }[] {
  const out: { tone: string; label: string }[] = [];
  for (const [e, n] of data.model[`${work},${ahead}`].places) {
    for (let k = 0; k < n; k++) out.push({ tone: e % 2 ? "b" : "a", label: k === 0 && n > 5 ? `+${e}`.replace("+0", "0") : "" });
  }
  while (out.length < PLACES) out.push({ tone: "", label: "" });
  return out;
}

const pct = (ns: number) => `${n1((ns / SPAN) * 100)}%`;

function bar(kind: string, label: string, p: Point, model: number): string {
  return `<div class="la-bar la-${kind}"><span class="la-name">${label}</span><span class="la-track"><i class="la-ink" style="width:${pct(p.ns)}"></i><i class="la-range" style="left:${pct(p.min)};width:${pct(p.max - p.min)}"></i><i class="la-model" style="left:${pct(model)}"></i></span><b>${n1(p.ns)} ns</b></div>`;
}

export function barsHtml(work: number, ahead: number): string {
  const at = (d: number) => data.timed[work].points.find((p) => p.ahead === d)!;
  const model = (d: number) => data.model[`${work},${d}`].ns;
  const second = ahead ? bar("with", `${ahead} ahead`, at(ahead), model(ahead)) : `<div class="la-bar la-empty"><span class="la-name">prefetch</span><span class="la-track"></span><b>&nbsp;</b></div>`;
  return bar("without", "no prefetch", at(0), model(0)) + second;
}

export function render(work = 16, ahead = 0): string {
  const radios = ROUNDS.map((w) => `<label><input type="radio" name="la-work" value="${w}" ${w === work ? "checked" : ""} disabled> ${w}</label>`).join("");
  const strip = cells(work, ahead).map((c) => `<i data-tone="${c.tone}">${c.label}</i>`).join("");
  const lines = data.model[`${work},${ahead}`].lines.map((l) => `<i data-line="${l}"></i>`).join("");
  const ticks = [0, 8, 16, 24, 32].map((t) => `<span style="left:${(t + 0.5) * 2.5}%">${t ? `+${t}` : "0"}</span>`).join("");
  return `<div class="la-controls">
  <div class="la-group" role="radiogroup" aria-label="Rounds of work on each element"><span class="la-head">Rounds of work</span>${radios}</div>
  <label class="la-group"><span class="la-head">Prefetch</span><input type="range" name="ahead" min="0" max="6" step="1" value="${AHEAD.indexOf(ahead)}" aria-valuetext="${name(ahead)}" disabled><output data-part="ahead">${name(ahead)}</output></label>
</div>
<p class="la-said" data-part="said" aria-live="polite">${said(work, ahead)}</p>
<p class="la-title">Scheduler in the model: ${PLACES} entries for waiting instructions</p>
<div class="la-strip" data-part="strip" aria-hidden="true">${strip}</div>
<p class="la-title">Cache line of each element, from the oldest element on</p>
<div class="la-lines" data-part="lines" aria-hidden="true">${lines}</div>
<div class="la-ticks" aria-hidden="true">${ticks}</div>
<p class="la-legend"><span data-line="here">in the cache</span><span data-line="loop">under way, requested by the load</span><span data-line="prefetch">under way, requested by a prefetch</span><span data-line="none">not requested yet</span></p>
<p class="la-title">Measured time per element</p>
<div class="la-bars" data-part="bars">${barsHtml(work, ahead)}</div>
<p class="la-legend"><span class="la-k-range">lowest to highest run</span><span class="la-k-model">model</span></p>`;
}

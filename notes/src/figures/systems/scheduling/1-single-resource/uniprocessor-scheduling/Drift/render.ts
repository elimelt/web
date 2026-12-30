// One run of draws in two units: as a share, and in turns. Each plot is an SVG
// stretched to the column's width, with its labels in HTML.

import { count } from "#lib/format.ts";
import { STEP, TURNS, lottery, shareAt, spread } from "./model.ts";

/** The seed of the run on the page. */
export const FIRST = 4;
const HIGH = 150;
/** Percent, and turns, at the top of each plot; the middle is 75% and 0. */
const SHARE = 8;
const AHEAD = 100;
const N = TURNS / STEP;

type Kind = "share" | "turns";
const y = (kind: Kind, ahead: number, k: number): string => {
  const part = kind === "share" ? (shareAt(ahead, k) - 75) / SHARE : ahead / AHEAD;
  return (HIGH / 2 - (Math.max(-1.2, Math.min(1.2, part)) * HIGH) / 2).toFixed(1);
};
export const curve = (kind: Kind, run: number[]): string => `M${run.slice(1).map((a, i) => `${i + 1} ${y(kind, a, (i + 1) * STEP)}`).join("L")}`;

function band(kind: Kind): string {
  const ks = Array.from({ length: N }, (_, i) => i + 1);
  const top = ks.map((i) => `${i} ${y(kind, spread(i * STEP), i * STEP)}`);
  const low = ks.map((i) => `${i} ${y(kind, -spread(i * STEP), i * STEP)}`).reverse();
  return `M${[...top, ...low].join("L")}Z`;
}

export const curvesHtml = (kind: Kind, runs: number[][]): string => runs.map((r, i) => `<path class="sd-lottery${i < runs.length - 1 ? " sd-old" : ""}" d="${curve(kind, r)}"/>`).join("");

export function readHtml(run: number[], k: number, stride = false): string {
  const ahead = run[k / STEP];
  const turns = Math.round(Math.abs(ahead));
  const where = turns ? `${turns} turn${turns === 1 ? "" : "s"} ${ahead > 0 ? "ahead" : "behind"}` : "within half a turn of its share";
  return `After ${count(k)} turns: <b class="sd-l">lottery</b> ${shareAt(ahead, k).toFixed(1)}%, ${where}.${stride ? ' <b class="sd-s">Stride</b> 75.0%, less than a turn off.' : ""}`;
}

function plot(kind: Kind, title: string, labels: [string, string, string], run: number[]): string {
  return `<p class="sd-title">${title}</p><div class="sd-plot" data-plot>
<svg viewBox="0 0 ${N} ${HIGH}" preserveAspectRatio="none" aria-hidden="true"><path class="sd-band" d="${band(kind)}"/><g data-part="${kind}">${curvesHtml(kind, [run])}</g><path class="sd-due" d="M0 ${HIGH / 2}H${N}"/><path class="sd-stride" d="M0 ${HIGH / 2}H${N}"/></svg>
<i class="sd-at" data-at></i><span style="top:0">${labels[0]}</span><span style="top:50%">${labels[1]}</span><span style="top:100%">${labels[2]}</span></div>`;
}

export function render(): string {
  const run = lottery(FIRST);
  return `${plot("share", "Share of the processor so far", ["83%", "75%", "67%"], run)}
${plot("turns", "Turns ahead of its share (+) or behind it (−)", ["+100", "0", "−100"], run)}
<p class="sd-axis"><span>0</span><span>${count(TURNS / 2)}</span><span>${count(TURNS)} turns</span></p>
<input type="range" name="k" min="${STEP}" max="${TURNS}" step="${STEP}" value="${TURNS}" aria-label="Turns" disabled>
<div class="sd-foot"><p data-part="read" aria-live="polite">${readHtml(run, TURNS)}</p><button type="button" name="again" disabled>Run another lottery</button></div>`;
}

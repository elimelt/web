// Markup for the exit-cost figure. The dot plot of recorded timings is
// static; the exit-rate panel under it is drawn by costParts(), which the
// client calls again whenever the slider moves.

import { esc } from "../../shared/format";
import {
  AXIS_DECADES,
  AXIS_MAX_NS,
  EXIT_COST_NS,
  GROUPS,
  PRESETS,
  ROWS,
  SLIDER_MAX,
  SLIDER_MIN,
  SLIDER_STEP,
  axisFraction,
  costWords,
  exitCost,
  formatNs,
  formatRate,
  presetKey,
  sliderFromRate,
  type Row,
} from "./model";

export interface Props {
  preset?: unknown;
  caption?: unknown;
}

// Every strip shares one x mapping: viewBox width SW with PAD on each side.
export const SW = 400;
const PAD = 20;
const STRIP_H = 18;
const AXIS_H = 22;
export const xOf = (ns: number): number => PAD + axisFraction(ns) * (SW - 2 * PAD);
const f2 = (v: number): string => String(Math.round(v * 100) / 100);

// Vertical jitter so runs with nearly equal times stay visible.
const jitter = (i: number): number => ((i % 5) - 2) * 2.2;

function strip(row: Row): string {
  const mid = STRIP_H / 2;
  const dots = row.runs
    .map((ns, i) => `<circle class="ec-dot" cx="${f2(xOf(ns))}" cy="${f2(mid + jitter(i))}" r="3"/>`)
    .join("");
  const m = f2(xOf(row.median));
  const label = `${row.label}: ${row.runs.length} runs, median ${formatNs(row.median)} per ${row.unit}, range ${formatNs(row.min)} to ${formatNs(row.max)}. ${row.note}`;
  return `<svg class="ec-strip" viewBox="0 0 ${SW} ${STRIP_H}" role="img" aria-label="${esc(label)}"><title>${esc(label)}</title>${dots}<line class="ec-median" x1="${m}" x2="${m}" y1="1" y2="${STRIP_H - 1}"/></svg>`;
}

function rowMarkup(row: Row): string {
  return `<div class="ec-row ec-${row.group}"><span class="ec-label">${esc(row.label)}</span>${strip(row)}<span class="ec-med">${esc(formatNs(row.median))}</span></div>`;
}

const tickLabel = (ns: number): string => (ns >= 1000 ? `${ns / 1000} µs` : `${ns} ns`);

function axis(): string {
  const ticks = AXIS_DECADES.map(
    (ns) => `<line class="ec-axis-tick" x1="${f2(xOf(ns))}" x2="${f2(xOf(ns))}" y1="0" y2="4"/><text class="ec-axis-label" x="${f2(xOf(ns))}" y="16" text-anchor="middle">${esc(tickLabel(ns))}</text>`,
  ).join("");
  return `<svg class="ec-axis" viewBox="0 0 ${SW} ${AXIS_H}" aria-hidden="true"><line class="ec-axis-line" x1="${PAD}" x2="${SW - PAD}" y1="0" y2="0"/>${ticks}</svg>`;
}

/** Decade gridlines behind the strip column; stretched to the rows' height. */
function grid(): string {
  const lines = [...AXIS_DECADES, AXIS_MAX_NS]
    .map((ns) => `<line x1="${f2(xOf(ns))}" x2="${f2(xOf(ns))}" y1="0" y2="100" vector-effect="non-scaling-stroke"/>`)
    .join("");
  return `<svg class="ec-grid" viewBox="0 0 ${SW} 100" preserveAspectRatio="none" aria-hidden="true">${lines}</svg>`;
}

export function plot(): string {
  const body = GROUPS.map(
    ({ group, title }) =>
      `<div class="ec-head ec-${group}"><span>${esc(title)}</span></div>` + ROWS.filter((r) => r.group === group).map(rowMarkup).join(""),
  ).join("");
  return `<div class="ec-rows"><div class="ec-body">${grid()}${body}</div><div class="ec-row ec-axis-row"><span class="ec-label"></span>${axis()}<span class="ec-med"></span></div></div>`;
}

export interface CostParts {
  rate: string;
  words: string;
  /** Width of the meter's fill, in percent of the bar. */
  fill: string;
}

/** The exit-rate panel's changing parts for a rate in exits per second. */
export function costParts(rate: number): CostParts {
  const cost = exitCost(rate, EXIT_COST_NS);
  return {
    rate: formatRate(rate),
    words: esc(costWords(cost)),
    fill: f2(cost.share * 100),
  };
}

/** The whole figure, rendered at build time with every control disabled. */
export function render(props: Props): string {
  const key = presetKey(props.preset);
  const rate = PRESETS[key].rate;
  const c = costParts(rate);
  const caption = typeof props.caption === "string" ? props.caption : "";
  return [
    `<figure class="ec" data-preset="${key}">`,
    `<p class="ec-setup">Measured in a Firecracker/KVM guest: 4 vCPUs, Intel Xeon (Emerald Rapids) at 2.10 GHz, Linux 6.18. Each dot is one run of a timed loop; the tick and the number are the median. Log scale.</p>`,
    plot(),
    `<p class="ec-caveat">The guest ran inside a cloud VM that may itself be nested, so these exit costs are higher than on bare-metal KVM.</p>`,
    `<div class="ec-cost">`,
    `<label class="ec-slider"><span>Exits per second per vCPU <output name="rate">${c.rate}</output></span>`,
    `<input type="range" name="rate" min="${SLIDER_MIN}" max="${SLIDER_MAX}" step="${SLIDER_STEP}" value="${f2(sliderFromRate(rate))}" aria-label="Exits per second per vCPU, log scale from 100 to 1,000,000" disabled></label>`,
    `<div class="ec-scale" aria-hidden="true"><span>100</span><span>1,000,000</span></div>`,
    `<div class="ec-meter" aria-hidden="true"><div class="ec-meter-fill" data-part="fill" style="width: ${c.fill}%"></div></div>`,
    `<p class="ec-words" data-part="words" aria-live="polite">${c.words}</p>`,
    `<p class="ec-note">Each exit is charged the median cpuid leaf 0 cost above, ${esc(formatNs(EXIT_COST_NS))}. Other exit reasons cost more or less.</p>`,
    `</div>`,
    caption ? `<figcaption>${esc(caption)}</figcaption>` : "",
    `</figure>`,
  ].join("");
}

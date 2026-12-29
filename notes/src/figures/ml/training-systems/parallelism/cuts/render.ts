// Markup of the two plots over tokens per step: bytes sent (log scale) and
// share of the step spent waiting. Text is HTML, so it keeps its size when the
// plot narrows; only the lines are SVG.

import { count } from "#lib/format.ts";
import { LLAMA_70B, MACHINES, NVLINK, sent, waiting } from "./model.ts";

export type Show = "sent" | "waiting";
/** The token slider runs over powers of two, in steps of an eighth. */
export const LOW = 10;
export const HIGH = 20;
export const START = 13;

interface Line {
  id: string;
  name: string;
  kind: "weights" | "activations";
  /** SVG dash pattern; solid without one. */
  dash?: string;
  at: (tokens: number) => number;
  /** Where the name stands: the power of two at its left end, and the side of the line. */
  label: { x: number; side: "above" | "below"; y?: number; text?: string };
}

const m = LLAMA_70B;
const GB = 1e9;
const DASHED = "6 4";
const DOTTED = "2 3";

export const LINES: Record<Show, Line[]> = {
  sent: [
    { id: "zero3", name: "ZeRO-3", kind: "weights", dash: DASHED, at: () => sent.zero3(m) / GB, label: { x: 10, side: "above" } },
    { id: "data", name: "Data parallelism", kind: "weights", at: () => sent.data(m) / GB, label: { x: 15.7, side: "below" } },
    { id: "tensor", name: "Tensor, 8 GPUs", kind: "activations", at: (t) => sent.tensor(m, t) / GB, label: { x: 12.6, side: "below" } },
    { id: "pipeline", name: "Pipeline, 8 stages", kind: "activations", dash: DASHED, at: (t) => sent.pipeline(m, t) / GB, label: { x: 12.6, side: "below" } },
  ],
  waiting: [
    { id: "pipeline", name: "Pipeline, 8 stages", kind: "activations", dash: DASHED, at: (t) => waiting.pipeline(t) * 100, label: { x: 12.2, side: "above" } },
    { id: "tensor16", name: "Tensor, 16 GPUs", kind: "activations", dash: DOTTED, at: (t) => waiting.tensor(m, t, MACHINES, 16) * 100, label: { x: 13.3, side: "below" } },
    { id: "tensor8", name: "Tensor, 8 GPUs", kind: "activations", at: (t) => waiting.tensor(m, t, NVLINK) * 100, label: { x: 13.3, side: "below" } },
    { id: "data", name: "Data parallelism", kind: "weights", at: (t) => waiting.data(m, t, MACHINES) * 100, label: { x: 13.3, side: "above" } },
  ],
};

const AXIS = {
  sent: { low: -2, high: 4, ticks: [0.01, 1, 100, 10000], tick: count, title: "GB sent by one GPU in a step", scale: "Each grid line is 100 times the one below." },
  waiting: { low: 0, high: 100, ticks: [0, 25, 50, 75, 100], tick: (v: number) => `${v}%`, title: "Share of the step spent waiting", scale: "" },
};

const X_TICKS = [10, 13, 16, 19];

export const left = (power: number): number => ((power - LOW) / (HIGH - LOW)) * 100;
/** Distance from the top, in percent of the plot's height. */
export function top(show: Show, value: number): number {
  const { low, high } = AXIS[show];
  return 100 - (((show === "sent" ? Math.log10(value) : value) - low) / (high - low)) * 100;
}

export function shown(show: Show, value: number): string {
  if (show === "waiting") return value > 0 && value < 1 ? "under 1%" : `${Math.round(value)}%`;
  return `${value < 1 ? value.toFixed(2) : value < 10 ? value.toFixed(1) : count(Math.round(value))} GB`;
}

/** About the plot's size on a wide screen; it stretches to fit. */
const W = 600;
const H = 304;

const path = (show: Show, line: Line): string => {
  const points = [];
  for (let i = 0; i <= 160; i++) {
    const power = LOW + ((HIGH - LOW) * i) / 160;
    points.push(`${((left(power) / 100) * W).toFixed(1)} ${((top(show, line.at(2 ** power)) / 100) * H).toFixed(1)}`);
  }
  return `M${points.join("L")}`;
};

export function render(show: Show): string {
  const axis = AXIS[show];
  const lines = LINES[show];
  const stroke = (l: Line) => `fill="none" stroke="currentColor" stroke-width="2.25"${l.dash ? ` stroke-dasharray="${l.dash}"` : ""}`;
  const swatch = (l: Line) => `<svg class="cp-swatch cp-${l.kind}" width="22" height="4" viewBox="0 0 22 4" aria-hidden="true"><path ${stroke(l)} d="M0 2H22"/></svg>`;
  return `<p class="cp-title">${axis.title}, Llama 3 70B${axis.scale ? ` <small>${axis.scale}</small>` : ""}</p>
<div class="cp-frame">
<div class="cp-ys" aria-hidden="true">${axis.ticks.map((v) => `<span style="top:${top(show, v).toFixed(2)}%">${axis.tick(v)}</span>`).join("")}</div>
<div class="cp-area" data-part="area">
${axis.ticks.map((v) => `<i class="cp-grid" style="top:${top(show, v).toFixed(2)}%"></i>`).join("")}
${lines.map((l) => `<svg class="cp-line cp-${l.kind}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path ${stroke(l)} vector-effect="non-scaling-stroke" d="${path(show, l)}"/></svg>`).join("\n")}
<i class="cp-mark" data-part="mark" style="left:${left(START)}%"></i>
${lines.map((l) => `<span class="cp-name cp-${l.kind} cp-${l.label.side}" style="left:${left(l.label.x)}%;top:${top(show, l.label.y ?? l.at(2 ** l.label.x)).toFixed(2)}%">${l.name}</span>`).join("\n")}
${lines.map((l) => `<i class="cp-dot cp-${l.kind}" data-dot="${l.id}" style="left:${left(START)}%;top:${top(show, l.at(2 ** START)).toFixed(2)}%"></i>`).join("")}
</div>
<div class="cp-xs" aria-hidden="true">${X_TICKS.map((p) => `<span style="left:${left(p)}%">${count(2 ** p)}</span>`).join("")}</div>
<input class="cp-slider" type="range" name="tokens" min="${LOW}" max="${HIGH}" step="0.125" value="${START}" aria-label="Tokens one copy of the model reads in a step" aria-valuetext="${count(2 ** START)}" disabled>
</div>
<p class="cp-at"><output data-part="tokens">${count(2 ** START)}</output> tokens read by one copy of the model in a step</p>
<dl class="cp-values">${lines.map((l) => `<div><dt>${swatch(l)}${l.name}</dt><dd data-value="${l.id}">${shown(show, l.at(2 ** START))}</dd></div>`).join("")}</dl>`;
}

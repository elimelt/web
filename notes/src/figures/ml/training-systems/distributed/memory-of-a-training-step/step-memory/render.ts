// Markup for the recorded step: four stacked areas under one fixed scale, the
// place and height of the peak, and what was alive at that moment.

import { BATCHES, FORWARD_ENDS, MiB, START, TOP, UPDATE_STARTS, curve, marks, peak, type Kind, type State } from "./model.ts";

const GROUPS = [
  ["state", "weights and Adam’s two moments"],
  ["saved", "saved for the backward pass"],
  ["grad", "gradients"],
  ["temp", "temporaries"],
] as const;
export const KINDS: [Kind, string][] = [
  ["foreach", "all weights at once"],
  ["fused", "in place"],
];

/** The state, in MiB: the same at every moment. */
const FLOOR = peak(START).groups[0] / MiB;

const mib = (bytes: number): string => (bytes / MiB).toFixed(1);
const pct = (x: number): string => `${(x * 100).toFixed(2)}%`;

/** One step-shaped area per group, stacked, in a box of 1000 by TOP. */
export function areas(s: State): string {
  const pts = curve(s);
  const base = pts.map(() => 0);
  return GROUPS.map(([name], g) => {
    const low = [...base];
    pts.forEach((p, i) => (base[i] += p.live[g] / 1024));
    const xs = [...pts.map((p) => p.x * 1000), 1000];
    const y = (v: number) => (TOP - v).toFixed(1);
    const line = (v: number[]) => v.map((h, i) => [`${xs[i].toFixed(1)},${y(h)}`, `${xs[i + 1].toFixed(1)},${y(h)}`]).flat();
    return `<path class="sm-${name}" d="M${line(base).join("L")}L${line(low).reverse().join("L")}Z"/>`;
  }).join("");
}

export function marksHtml(s: State, seen: number[]): string {
  return marks(s.kind, seen)
    .map((group) => {
      const here = group.some((p) => p.batch === s.batch);
      const p = group.find((q) => q.batch === s.batch) ?? group.at(-1)!;
      // At the end of the backward pass only the room over the update is free.
      const side = p.x < 0.6 ? "sm-right" : p.x > 0.85 ? "sm-left" : "sm-over";
      return `<span class="sm-mark ${side}${here ? " sm-here" : ""}" style="left:${pct(p.x)};bottom:${pct(p.total / MiB / TOP)}"><span>${mib(p.total)} MiB <small>batch ${group.map((q) => q.batch).join(", ")}</small></span></span>`;
    })
    .join("");
}

export function when(s: State): string {
  const p = peak(s);
  if (p.phase === "optimizer") return "during Adam’s update";
  return p.x < 0.4 ? "as the backward pass begins" : "as the backward pass ends";
}

export const says = (s: State): string => `With batch ${s.batch} the step is fullest <b>${when(s)}</b>: ${mib(peak(s).total)} MiB.`;

export function aliveHtml(s: State): string {
  const p = peak(s);
  return GROUPS.map(([name, label], g) => `<li><i class="sm-${name}"></i><span>${label}</span><b>${mib(p.groups[g])}</b></li>`).join("");
}

const choice = (name: string, value: string | number, label: string, on: boolean): string =>
  `<label><input type="radio" name="${name}" value="${value}"${on ? " checked" : ""} disabled><span>${label}</span></label>`;

export function render(): string {
  const s = START;
  const grid = [0, 200, 400, 600].map((v) => `<span class="sm-tick" style="bottom:${pct(v / TOP)}"><small>${v}${v === 600 ? " MiB" : ""}</small></span>`).join("");
  const bands = [
    ["forward", 0, FORWARD_ENDS],
    ["backward", FORWARD_ENDS, UPDATE_STARTS],
    ["update", UPDATE_STARTS, 1],
  ] as const;
  return `<div class="sm-choices">
<fieldset class="sm-batch"><legend>Batch, in sequences of 64 tokens</legend><div>${BATCHES.map((b) => choice("sm-batch", b, String(b), b === s.batch)).join("")}</div></fieldset>
<fieldset class="sm-kind"><legend>Adam updates</legend><div>${KINDS.map(([k, label]) => choice("sm-kind", k, label, k === s.kind)).join("")}</div></fieldset>
</div>
<p class="sm-says" data-part="says" aria-live="polite">${says(s)}</p>
<div class="sm-plot"><svg viewBox="0 0 1000 ${TOP}" preserveAspectRatio="none" aria-hidden="true" data-part="areas">${areas(s)}</svg>
<div class="sm-grid">${grid}</div><span class="sm-floor">weights and Adam’s two moments, always ${FLOOR.toFixed(0)} MiB</span>
${[FORWARD_ENDS, UPDATE_STARTS].map((x) => `<span class="sm-edge" style="left:${pct(x)};bottom:${pct(FLOOR / TOP)}"></span>`).join("")}
<div class="sm-marks" data-part="marks">${marksHtml(s, [s.batch])}</div><div class="sm-marks sm-all">${marksHtml(s, BATCHES)}</div></div>
<div class="sm-bands">${bands.map(([name, from, to]) => `<span style="width:${pct(to - from)}">${name}</span>`).join("")}</div>
<p class="sm-key">In memory at the fullest moment, in MiB</p>
<ul class="sm-alive" data-part="alive">${aliveHtml(s)}</ul>`;
}

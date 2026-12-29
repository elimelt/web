// Markup for the timetable: a row per layer, time to the right, every setting
// drawn to the same scale.

import { GATHERS, LAYERS, LEADS, SPAN, START, simulate, type Setting } from "./model.ts";

const pct = (t: number): string => `${((100 * t) / SPAN).toFixed(2)}%`;
const bar = (cls: string, from: number, to: number): string =>
  to > from ? `<i class="ft-${cls}" style="left:${pct(from)};width:${pct(to - from)}"></i>` : "";

const GATHER_NAMES: Record<number, string> = { 0.5: "half as long as the layer", 1: "as long", 1.5: "1½ times as long" };
const LEAD_NAMES: Record<number, string> = { 0: "when it is due", 1: "1 layer early", 2: "2 early", 4: "4 early" };

/** The rows: weights arriving, held, in use, and gradients leaving. */
export function rows(s: Setting): string {
  const { visits, stays, total } = simulate(s);
  const layers = Array.from({ length: LAYERS }, (_, layer) => {
    const mine = visits.filter((v) => v.layer === layer);
    const bars = [
      ...stays.filter((x) => x.layer === layer).map((x) => bar("held", x.from, x.to)),
      ...mine.map((v) => bar("arrive", v.from, v.ready)),
      ...mine.map((v) => bar("run", v.run, v.end)),
      ...mine.map((v) => bar("send", v.sendFrom, v.sendTo)),
    ].join("");
    return `<div class="ft-row"><span>${layer ? "" : "layer "}${layer + 1}</span><div>${bars}</div></div>`;
  }).join("");
  let at = 0;
  const waits = visits.map((v) => {
    const gap = bar("wait", at, v.run);
    at = v.end;
    return gap;
  });
  waits.push(bar("wait", at, total));
  const turn = visits[LAYERS - 1].end;
  return `<div class="ft-row ft-head"><span></span><div><b style="left:0">forward</b><b style="left:${pct(turn)}">backward</b></div></div>
${layers}
<div class="ft-row ft-gpu"><span>GPU waits</span><div>${waits.join("")}</div></div>`;
}

export function verdict(s: Setting): string {
  const { waiting, total, held } = simulate(s);
  return `<p>The GPU waits <strong>${Math.round((100 * waiting) / total)}%</strong> of the step.</p><p>It holds up to <strong>${held} of ${LAYERS}</strong> layers in full.</p>`;
}

function choice(name: string, legend: string, options: [string, string][], now: string): string {
  return `<div class="ft-choice" role="radiogroup" aria-labelledby="ft-${name}-is"><span id="ft-${name}-is">${legend}</span><div>${options
    .map(([value, label]) => `<label><input type="radio" name="ft-${name}" value="${value}"${value === now ? " checked" : ""} disabled><span>${label}</span></label>`)
    .join("")}</div></div>`;
}

export function render(): string {
  return `<div class="ft-controls">
${choice("lead", "Start each gather", LEADS.map((x) => [String(x), LEAD_NAMES[x]]), String(START.lead))}
${choice("gather", "A gather takes", GATHERS.map((x) => [String(x), GATHER_NAMES[x]]), String(START.gather))}
${choice("keep", "After the forward pass", [["drop", "drop the weights"], ["keep", "keep them"]], "drop")}
</div>
<div class="ft-verdict" data-part="verdict" aria-live="polite">${verdict(START)}</div>
<div class="ft-chart" data-part="chart" aria-hidden="true">${rows(START)}</div>
<p class="ft-key"><span><i class="ft-arrive"></i>weights arriving</span> <span><i class="ft-held"></i>held</span> <span><i class="ft-run"></i>in use</span> <span><i class="ft-send"></i>gradients leaving</span></p>
<p class="ft-note">A simulation: eight equal layers, a backward pass twice as long as the forward, and a link that carries one message at a time. Time runs to the right.</p>`;
}

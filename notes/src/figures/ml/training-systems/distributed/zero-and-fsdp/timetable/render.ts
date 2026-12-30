// Markup for the timetable: a row per layer, time to the right, one scale for
// all settings at the same speed of the link.

import { GATHERS, LAYERS, LEADS, START, simulate, span, type Setting } from "./model.ts";

const GATHER_NAMES: Record<number, string> = { 0.5: "half as long as the layer", 1: "as long", 1.5: "1½ times as long" };
const LEAD_NAMES: Record<number, string> = { 0: "when it is due", 1: "1 layer early", 2: "2 early", 4: "4 early" };

/** The rows: weights arriving, held, in use, and gradients leaving. */
export function rows(s: Setting): string {
  const { visits, stays, total } = simulate(s);
  const longest = span(s.gather);
  const pct = (t: number): string => `${((100 * t) / longest).toFixed(2)}%`;
  const bar = (cls: string, from: number, to: number): string =>
    to > from ? `<i class="ft-${cls}" style="left:${pct(from)};width:${pct(to - from)}"></i>` : "";
  const turn = visits[LAYERS - 1].end;
  // Every row stops where the step does, and has a line where the way back starts.
  const row = (cls: string, label: string, bars: string) =>
    `<div class="ft-row ${cls}"><span>${label}</span><div><s style="width:${pct(total)}"></s>${bars}<u style="left:${pct(turn)}"></u></div></div>`;
  const layers = Array.from({ length: LAYERS }, (_, layer) => {
    const mine = visits.filter((v) => v.layer === layer);
    const bars = [
      ...stays.filter((x) => x.layer === layer).map((x) => bar("held", x.from, x.to)),
      ...mine.map((v) => bar("arrive", v.from, v.ready)),
      ...mine.map((v) => bar("run", v.run, v.end)),
      ...mine.map((v) => bar("send", v.sendFrom, v.sendTo)),
    ].join("");
    return row("", `${layer ? "" : "layer "}${layer + 1}`, bars);
  }).join("");
  let at = 0;
  const waits = visits.map((v) => {
    const gap = bar("wait", at, v.run);
    at = v.end;
    return gap;
  });
  waits.push(bar("wait", at, total));
  return `<div class="ft-row ft-head"><span></span><div><b style="right:${pct(longest - turn)}">forward</b><b style="left:${pct(turn)}">backward</b>${total < 0.8 * longest ? `<b style="left:${pct(total)}">end</b>` : ""}</div></div>
${layers}
${row("ft-gpu", "waiting", waits.join(""))}`;
}

export function verdict(s: Setting): string {
  const { waiting, total, held } = simulate(s);
  return `<p>The GPU holds up to <strong>${held} of ${LAYERS}</strong> layers, arriving ones included.</p><p>It waits <strong>${Math.round((100 * waiting) / total)}%</strong> of the step.</p>`;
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
<p class="ft-note">A simulation of eight equal layers. The backward pass takes twice as long as the forward, and a layer’s gradients take as long as its gather, as when both are in 16 bits. The link carries one message at a time. Steps are drawn to the same scale only if their gathers take equally long.</p>`;
}

// Markup for the deficit round robin stepper. The build renders the preset
// after its last visit with every control disabled; the client redraws the
// same parts from these functions after each step or quantum change.

import { esc, num } from "../../shared/format";
import { maxLag, PRESETS, presetKey, simulate, view, type Scenario, type Sim, type View } from "./model";

export interface Props {
  preset?: unknown;
  quantum?: unknown;
  caption?: unknown;
}

const COLORS = ["var(--fig-blue)", "var(--fig-orange)", "var(--fig-green)", "var(--fig-purple)"];
export const color = (f: number): string => COLORS[f % COLORS.length];

const int = (x: number): string => Math.round(x).toLocaleString("en-US");

export function quantumOf(scenario: Scenario, q: unknown): number {
  const n = typeof q === "number" ? q : typeof q === "string" ? Number(q) : NaN;
  return Number.isFinite(n) && n >= 50 && n <= 3000 ? Math.round(n) : scenario.quantum;
}

export function build(key: string, quantum: number): Sim {
  return simulate(PRESETS[key].flows.map((f) => f.sizes), quantum);
}

/** One row per flow: remaining packets as boxes, and the deficit counter. */
export function flows(key: string, sim: Sim, v: View): string {
  const scen = PRESETS[key];
  const widest = Math.max(...sim.byFlow.map((ids) => ids.reduce((s, id) => s + sim.packets[id].size, 0)));
  const scale = sim.quantum + sim.lmax;
  const cur = v.last ? v.last.flow : -1;
  return scen.flows
    .map((fl, f) => {
      const boxes = sim.byFlow[f]
        .map((id) => {
          const p = sim.packets[id];
          const sent = p.visit >= 0 && p.visit < v.steps;
          const w = (100 * p.size) / widest;
          return `<span class="drr-pkt${sent ? " drr-gone" : ""}" style="width:${w.toFixed(2)}%" title="${p.size} B"></span>`;
        })
        .join("");
      const d = v.deficit[f];
      const bar = Math.min(100, (100 * d) / scale);
      return `<div class="drr-row${f === cur ? " drr-cur" : ""}" style="--drr-c:${color(f)}">
<span class="drr-name">${esc(fl.name)}</span>
<span class="drr-queue">${boxes}</span>
<span class="drr-def"><span class="drr-defbar"><span style="width:${bar.toFixed(1)}%"></span></span><span class="drr-defnum">${int(d)}</span></span>
</div>`;
    })
    .join("");
}

/** One sentence describing the latest visit. */
export function say(key: string, sim: Sim, v: View): string {
  const names = PRESETS[key].flows.map((f) => f.name);
  if (!v.last) return `Round 1 starts. Every flow's deficit is 0 and the quantum is ${int(sim.quantum)} bytes.`;
  const x = v.last;
  const sizes = x.sent.map((id) => int(sim.packets[id].size));
  const sends = sizes.length === 0 ? "sends nothing" : `sends ${sizes.length === 1 ? "a" : sizes.length} packet${sizes.length === 1 ? "" : "s"} (${sizes.join(" + ")} B)`;
  const why = x.emptied ? "its queue is empty, so the deficit resets to 0" : `the next packet (${int(x.blockedBy)} B) does not fit, so it keeps ${int(x.after)}`;
  return `Round ${x.round}, flow ${esc(names[x.flow])}: deficit ${int(x.before)} + ${int(sim.quantum)} = ${int(x.credit)}; it ${sends}; ${why}.`;
}

export function stats(sim: Sim, v: View): string {
  const ratio = (x: number) => num(x / sim.lmax, 2);
  const lag = v.lagPacket < 0 ? "none sent yet" : v.maxLag <= 0 ? "none (every packet sent so far is ahead of GPS)" : `${int(v.maxLag)} byte-times (${ratio(v.maxLag)} × L<sub>max</sub>)`;
  const wfq = Math.max(0, maxLag(sim, "wfq"));
  const drr = Math.max(0, maxLag(sim, "drr"));
  return `<span>Sent <b>${v.sentCount}</b> of ${sim.packets.length} packets in <b>${v.steps}</b> visits</span>
<span>DRR's largest lag behind GPS so far: <b>${lag}</b></span>
<span>Whole schedule: DRR ${int(drr)} (${ratio(drr)} × L<sub>max</sub>), WFQ ${int(wfq)} on the same packets</span>`;
}

const X0 = 34;
const X1 = 434;

/** Timeline: GPS finish ticks above, DRR transmissions below, lag connectors between. */
export function timeline(sim: Sim, v: View): string {
  const x = (t: number) => X0 + ((X1 - X0) * t) / sim.total;
  const parts: string[] = [];
  parts.push(`<text class="drr-lane" x="0" y="30">GPS</text><text class="drr-lane" x="0" y="78">DRR</text>`);
  parts.push(`<line class="drr-axis" x1="${X0}" x2="${X1}" y1="92" y2="92"/>`);
  for (const t of [0, sim.total / 2, sim.total]) {
    parts.push(`<line class="drr-axis" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="92" y2="96"/><text class="drr-tick" x="${x(t).toFixed(1)}" y="108" text-anchor="${t === 0 ? "start" : t === sim.total ? "end" : "middle"}">${int(t)}${t === sim.total ? " B" : ""}</text>`);
  }
  for (const p of sim.packets) {
    const sent = p.visit >= 0 && p.visit < v.steps;
    const gx = x(p.gps).toFixed(1);
    if (sent) {
      const dx = x(p.drr).toFixed(1);
      const hot = v.maxLag > 0 && sim.packets.indexOf(p) === v.lagPacket;
      parts.push(`<line class="drr-link${hot ? " drr-hot" : ""}" x1="${gx}" y1="36" x2="${dx}" y2="64"/>`);
      parts.push(`<rect class="drr-tx" x="${x(p.drr - p.size).toFixed(1)}" y="64" width="${Math.max(0.8, x(p.drr) - x(p.drr - p.size)).toFixed(1)}" height="20" style="fill:${color(p.flow)}"/>`);
    }
    parts.push(`<line class="drr-gps${sent ? "" : " drr-dim"}" x1="${gx}" y1="16" x2="${gx}" y2="36" style="stroke:${color(p.flow)}"/>`);
  }
  if (v.steps > 0) parts.push(`<line class="drr-now" x1="${x(v.now).toFixed(1)}" x2="${x(v.now).toFixed(1)}" y1="10" y2="90"/>`);
  return parts.join("");
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const scen = PRESETS[key];
  const q = quantumOf(scen, props.quantum);
  const sim = build(key, q);
  const v = view(sim, sim.visits.length);
  const caption = typeof props.caption === "string" ? props.caption : "";
  return `<figure class="drr" data-preset="${key}" data-quantum="${q}" aria-label="${esc(scen.label)}">
<div class="drr-flows" data-part="flows">${flows(key, sim, v)}</div>
<p class="drr-say" data-part="say" aria-live="polite">${say(key, sim, v)}</p>
<svg class="drr-chart" viewBox="0 0 440 112" role="img" aria-label="Fluid GPS finish times above, DRR transmissions below, one line from each packet's GPS finish to its DRR departure" data-part="chart">${timeline(sim, v)}</svg>
<div class="drr-stats" data-part="stats">${stats(sim, v)}</div>
<div class="drr-controls">
<span class="drr-buttons"><button type="button" name="reset" disabled>Reset</button><button type="button" name="back" disabled>Back</button><button type="button" name="step" disabled>Step</button><button type="button" name="end" disabled>To end</button></span>
<label class="drr-slider"><span>Quantum <output name="quantum-out">${int(q)} B</output></span><input type="range" name="quantum" min="50" max="3000" step="50" value="${q}" disabled></label>
</div>
${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}
</figure>`;
}

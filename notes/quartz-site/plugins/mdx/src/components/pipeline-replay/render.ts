// Markup for the pipeline replay figure, a static figure: small multiples of
// all eight schedules. Each row is one schedule; its left cell is the
// recorded step (one lane per rank, compute actions colored by kind, blocked
// send/receive waits under them) and its right cell is the same per-rank
// action lists replayed with equal action costs and free communication. Each
// column shares one time axis, so row lengths compare directly.

import { esc, num } from "../../shared/format";
import { metrics, SCHEDULES, stagesOf, unitSim, type Lane, type Sched } from "./model";

export interface Props {
  caption?: string;
}

const KIND_NAME: Record<string, string> = { F: "forward", I: "backward for inputs", W: "backward for weights", B: "full backward" };

const pct = (x: number) => `${num(x * 100, 1)}%`;

export interface Cell {
  lanes: Lane[];
  idleMean: number;
  span: number;
}

export function recordedCell(s: Sched): Cell {
  const m = metrics(s.lanes, s.v);
  return { lanes: s.lanes, idleMean: m.idleMean, span: m.t1 };
}

export function simCell(s: Sched): Cell {
  const sim = unitSim(s);
  return { lanes: sim.lanes, idleMean: sim.metrics.idleMean, span: sim.metrics.t1 };
}

/** The shared horizon of each column: the longest recorded step in ms, and the longest replay in chunk forwards. */
export function horizons(): { recorded: number; sim: number } {
  return {
    recorded: Math.max(...SCHEDULES.map((s) => recordedCell(s).span)),
    sim: Math.max(...SCHEDULES.map((s) => simCell(s).span)),
  };
}

export function cellHtml(s: Sched, c: Cell, horizon: number, waits: boolean): string {
  // Two decimals of a percent are under a hundredth of a pixel at page width;
  // the markup holds about 2,400 of these spans, so it is kept short.
  const pos = (t: number) => `${+((t / horizon) * 100).toFixed(2)}%`;
  const tracks = c.lanes.map((lane, r) => {
    const mine = stagesOf(s, r);
    const segs = lane.ev
      .map(([k, stage, , a, b]) => `<i class="pplr-${k}${mine.indexOf(stage) > 0 ? "2" : ""}" style="left:${pos(a)};width:${pos(b - a)}"></i>`)
      .join("");
    const w = waits ? lane.waits.map(([a, b]) => `<b style="left:${pos(a)};width:${pos(b - a)}"></b>`).join("") : "";
    return `<div class="pplr-track">${segs}${w}</div>`;
  });
  return `<div class="pplr-cell"><div class="pplr-lanes">${tracks.join("")}</div><span class="pplr-idle">idle ${pct(c.idleMean)}</span></div>`;
}

export function rowHtml(s: Sched, h = horizons()): string {
  const rec = recordedCell(s);
  const sim = simCell(s);
  const label =
    `${s.name}, ${s.v > 1 ? `${s.v} stages per rank` : "one stage per rank"}: recorded step ${num(rec.span, 0)} ms with ranks idle ${pct(rec.idleMean)} on average; ` +
    `with equal costs and free communication ${num(sim.span, 0)} chunk forwards and ${pct(sim.idleMean)} idle.`;
  return `<div class="pplr-row" role="img" aria-label="${esc(label)}"><span class="pplr-name">${esc(s.name.replace(/ \(.*\)$/, ""))}</span>${cellHtml(s, rec, h.recorded, true)}${cellHtml(s, sim, h.sim, false)}</div>`;
}

function axis(horizon: number, unit: string): string {
  const steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500];
  const step = steps.find((x) => horizon / x <= 4) ?? 1000;
  const ticks: string[] = [];
  for (let t = 0; t <= horizon + 1e-9; t += step) ticks.push(`<span style="left:${((t / horizon) * 100).toFixed(3)}%">${t}</span>`);
  return `<div class="pplr-axis">${ticks.join("")}<em>${unit}</em></div>`;
}

export function render(props: Props = {}): string {
  const h = horizons();
  const keys = (["F", "I", "W", "B"] as const).map((k) => `<span class="pplr-key pplr-${k}"></span>${k} ${KIND_NAME[k]} `).join("");
  return `<figure class="pplr">
<div class="pplr-legend" aria-hidden="true">${keys}<span class="pplr-key pplr-gap"></span>idle <span class="pplr-key pplr-waitkey"></span>blocked in send/receive. Each cell has one lane per rank, rank 0 on top; lighter shades are a rank's second stage.</div>
<div class="pplr-grid">
<div class="pplr-row pplr-colhead" aria-hidden="true"><span class="pplr-name"></span><span>Recorded step</span><span>Equal costs, free communication</span></div>
${SCHEDULES.map((s) => rowHtml(s, h)).join("\n")}
<div class="pplr-row" aria-hidden="true"><span class="pplr-name"></span>${axis(h.recorded, "ms")}${axis(h.sim, "chunk forwards")}</div>
</div>
${props.caption ? `<figcaption>${esc(props.caption)}</figcaption>` : ""}
</figure>`;
}

// Markup for the warp-issue figure. render() draws the preset's finished state
// with its controls disabled; the client redraws the same parts from these
// functions after each change.

import { esc, num } from "../../shared/format";
import {
  bound,
  curve,
  KERNEL_LABEL,
  KERNELS,
  MAX_WARPS,
  MEASURE,
  presetKey,
  PRESETS,
  S,
  shape,
  simulate,
  WARM,
  type Kernel,
  type Policy,
  type State,
} from "./model";

export const TRACE_LEN = 1200; // cycles shown in the timeline
const TW = 600; // timeline viewBox width
const ROW = 9;
const GAP = 2;
const SLOT_GAP = 7;
const SLOT_H = 9;
export const TH = MAX_WARPS * (ROW + GAP) + SLOT_GAP + SLOT_H;
const cx = TW / TRACE_LEN; // x units per cycle
const TICK = 1.8; // minimum drawn width of a one-cycle issue

const POLICY_LABEL: Record<Policy, string> = { gto: "Greedy then oldest", lrr: "Round robin" };
// Whole percent, except that a value just short of 1 reads 99.x%, so a curve
// that has not yet reached 100% is not reported as having done so.
const pct = (v: number) => (v < 1 && Math.round(v * 100) === 100 ? `${Math.min(99.9, Math.round(v * 1000) / 10).toFixed(1)}%` : `${Math.round(v * 100)}%`);
const int = (v: number) => Math.round(v).toLocaleString("en-US");
const warps = (n: number) => `${n} ${n === 1 ? "warp" : "warps"}`;

export interface View {
  run: ReturnType<typeof simulate>;
  util: number[]; // issue utilisation for W = 1..16
}

export function compute(s: State): View {
  const run = simulate(s.kernel, s.W, s.L, s.policy, { trace: { from: WARM, len: TRACE_LEN } });
  return { run, util: curve(s.kernel, s.L, s.policy) };
}

/** Rows of the timeline: one path per state, so a redraw touches a handful of nodes. */
export function timelineSvg(s: State, v: View): string {
  const paths: Record<number, string[]> = { 1: [], 2: [], 3: [], 4: [], 5: [] };
  const slot: Record<string, string[]> = { alu: [], mem: [], empty: [] };
  const trace = v.run.trace!;
  const issuer = new Int8Array(TRACE_LEN).fill(-1);
  for (let w = 0; w < s.W; w++) {
    const y = w * (ROW + GAP);
    let t = 0;
    while (t < TRACE_LEN) {
      const st = trace[w * TRACE_LEN + t];
      let e = t + 1;
      while (e < TRACE_LEN && trace[w * TRACE_LEN + e] === st) e++;
      if (st === S.IssueAlu || st === S.IssueMem) {
        for (let k = t; k < e; k++) issuer[k] = st;
        const x0 = t * cx;
        const width = Math.max((e - t) * cx, TICK);
        paths[st].push(`M${(x0 - (width - (e - t) * cx) / 2).toFixed(2)} ${y}h${width.toFixed(2)}v${ROW}h-${width.toFixed(2)}z`);
      } else {
        paths[st].push(`M${(t * cx).toFixed(2)} ${y}h${((e - t) * cx).toFixed(2)}v${ROW}h-${((e - t) * cx).toFixed(2)}z`);
      }
      t = e;
    }
  }
  const ys = MAX_WARPS * (ROW + GAP) + SLOT_GAP;
  let t = 0;
  while (t < TRACE_LEN) {
    const st = issuer[t];
    let e = t + 1;
    while (e < TRACE_LEN && issuer[e] === st) e++;
    const key = st === S.IssueAlu ? "alu" : st === S.IssueMem ? "mem" : "empty";
    const width = key === "empty" ? (e - t) * cx : Math.max((e - t) * cx, TICK);
    const x0 = key === "empty" ? t * cx : t * cx - (width - (e - t) * cx) / 2;
    slot[key].push(`M${x0.toFixed(2)} ${ys}h${width.toFixed(2)}v${SLOT_H}h-${width.toFixed(2)}z`);
    t = e;
  }
  const idle: string[] = [];
  for (let w = s.W; w < MAX_WARPS; w++) {
    const y = w * (ROW + GAP) + ROW / 2;
    idle.push(`M0 ${y}H${TW}`);
  }
  const p = (cls: string, d: string[]) => (d.length ? `<path class="${cls}" d="${d.join("")}"/>` : "");
  return [
    p("wis-idle", idle),
    p("wis-wl", paths[S.WaitLoad]),
    p("wis-wa", paths[S.WaitAlu]),
    p("wis-rd", paths[S.Ready]),
    p("wis-ia", paths[S.IssueAlu]),
    p("wis-im", paths[S.IssueMem]),
    p("wis-empty", slot.empty),
    p("wis-ia", slot.alu),
    p("wis-im", slot.mem),
  ].join("");
}

export function timelineLabel(s: State, v: View): string {
  const issued = v.run.trace ? Array.from(v.run.trace).filter((x) => x === S.IssueAlu || x === S.IssueMem).length : 0;
  return `Simulated timeline of ${warps(s.W)} over ${int(TRACE_LEN)} cycles: ${int(issued)} instructions issued, ${int(TRACE_LEN - issued)} issue cycles empty.`;
}

// utilisation chart
const CW = 600;
const CH = 220;
const CM = { left: 58, right: 14, top: 12, bottom: 46 };
const px = (W: number) => CM.left + ((W - 1) / (MAX_WARPS - 1)) * (CW - CM.left - CM.right);
const py = (u: number) => CM.top + (1 - u) * (CH - CM.top - CM.bottom);

export function chartSvg(s: State, v: View): string {
  const b = bound(s.kernel, s.L);
  const out: string[] = [];
  for (const u of [0, 0.5, 1]) {
    out.push(`<line class="wis-grid" x1="${CM.left}" x2="${CW - CM.right}" y1="${py(u)}" y2="${py(u)}"/>`);
    out.push(`<text class="wis-tick" x="${CM.left - 9}" y="${py(u) + 4}" text-anchor="end">${u * 100}%</text>`);
  }
  for (const W of [1, 4, 8, 12, 16]) {
    out.push(`<text class="wis-tick" x="${px(W)}" y="${CH - CM.bottom + 20}" text-anchor="middle">${W}</text>`);
  }
  out.push(`<text class="wis-axis" x="${(CM.left + CW - CM.right) / 2}" y="${CH - 5}" text-anchor="middle">resident warps per scheduler</text>`);
  // the closed form, sampled finely so its corner is drawn where it falls
  const pts: string[] = [];
  for (let k = 0; k <= 300; k++) {
    const W = 1 + (k / 300) * (MAX_WARPS - 1);
    pts.push(`${px(W).toFixed(1)},${py(b.at(W)).toFixed(1)}`);
  }
  out.push(`<polyline class="wis-bound" points="${pts.join(" ")}"/>`);
  v.util.forEach((u, i) => {
    const sel = i + 1 === s.W;
    out.push(`<circle class="wis-dot${sel ? " wis-sel" : ""}" cx="${px(i + 1).toFixed(1)}" cy="${py(Math.min(u, 1)).toFixed(1)}" r="${sel ? 5.5 : 4}"/>`);
  });
  return out.join("");
}

export function chartLabel(s: State, v: View): string {
  const b = bound(s.kernel, s.L);
  const fmt = (w: number) => (w >= 100 ? int(w) : num(w, 1));
  const knee =
    b.bwCap < 1
      ? `levels off at ${pct(b.bwCap)} from βT₁/D ≈ ${fmt(b.wBw)} warps`
      : `reaches 100% at T₁/n ≈ ${fmt(b.wIssue)} warps`;
  return `Simulated issue-slot utilisation for 1 to 16 warps: ${v.util.map((u, i) => `${warps(i + 1)} ${pct(u)}`).join(", ")}. Little's-law bound ${knee}.`;
}

export function shapeText(k: Kernel): string {
  const sh = shape(k);
  const alu = sh.n - sh.loads - sh.stores - 1;
  return `Loop body: ${sh.n} SASS instructions (${sh.loads} ${sh.loads === 1 ? "load" : "loads"}, ${sh.stores} store, ${alu} ALU, 1 branch), ${int(sh.bytes)} bytes per warp per iteration.`;
}

export function statsHtml(s: State, v: View): string {
  const b = bound(s.kernel, s.L);
  const fmt = (w: number) => (w >= 100 ? int(w) : num(w, 1));
  const cell = (label: string, value: string) => `<div class="wis-stat"><dt>${label}</dt><dd>${value}</dd></div>`;
  return [
    cell("Issue slot busy", pct(v.run.issued / MEASURE)),
    cell("Memory pipe busy", pct(v.run.busy / MEASURE)),
    cell("Warps to fill the issue slot, T₁/n", fmt(b.wIssue)),
    cell("Warps to fill the memory pipe, βT₁/D", fmt(b.wBw)),
  ].join("");
}

export function readout(s: State, v: View): string {
  const b = bound(s.kernel, s.L);
  const sh = shape(s.kernel);
  const empty = v.run.emptyMem + v.run.emptyAlu;
  return `One warp alone repeats the loop every ${int(b.T1)} cycles (T₁). Bound for ${warps(s.W)}: min(1, ${s.W}·${sh.n}/${int(b.T1)}, ${sh.n}β/${int(sh.bytes)}) = ${pct(b.at(s.W))}. Empty issue cycles: ${int(empty)} of ${int(MEASURE)}, ${int(v.run.emptyMem)} with a warp waiting on a load.`;
}

function buttons(name: string, items: [string, string][], value: string): string {
  return items
    .map(([k, label]) => `<button type="button" name="${name}" value="${k}" aria-pressed="${k === value}" disabled>${esc(label)}</button>`)
    .join("");
}

export interface Props {
  preset?: string;
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const s = PRESETS[key];
  const v = compute(s);
  const legend: [string, string][] = [
    ["wis-ia", "issues ALU or branch"],
    ["wis-im", "issues load or store"],
    ["wis-rd", "ready, not picked"],
    ["wis-wl", "waits on a load"],
    ["wis-wa", "waits on an ALU result"],
    ["wis-empty", "issue slot empty"],
  ];
  return `<figure class="wis" data-preset="${key}">
<div class="wis-controls">
<div class="wis-group" role="group" aria-label="Kernel"><span class="wis-glabel">Kernel</span>${buttons("kernel", KERNELS.map((k) => [k, KERNEL_LABEL[k]]), s.kernel)}</div>
<div class="wis-group" role="group" aria-label="Scheduler"><span class="wis-glabel">Scheduler</span>${buttons("policy", (["gto", "lrr"] as Policy[]).map((p) => [p, POLICY_LABEL[p]]), s.policy)}</div>
<label class="wis-slider"><span>Resident warps W <output name="w-out">${s.W}</output></span><input type="range" name="warps" min="1" max="${MAX_WARPS}" step="1" value="${s.W}" aria-valuetext="${warps(s.W)}" disabled></label>
<label class="wis-slider"><span>Load latency L <output name="l-out">${s.L} cycles</output></span><input type="range" name="latency" min="0" max="1000" step="4" value="${s.L}" aria-valuetext="${s.L} cycles" disabled></label>
</div>
<p class="wis-shape" data-part="shape">${esc(shapeText(s.kernel))}</p>
<svg class="wis-timeline" data-part="timeline" viewBox="0 0 ${TW} ${TH}" role="img" aria-label="${esc(timelineLabel(s, v))}">${timelineSvg(s, v)}</svg>
<div class="wis-tl-axis"><span>cycle ${int(WARM)}</span><span>cycle ${int(WARM + TRACE_LEN)}</span></div>
<ul class="wis-legend">${legend.map(([cls, label]) => `<li><svg viewBox="0 0 12 10" aria-hidden="true"><rect class="${cls}" width="12" height="10"/></svg><span>${label}</span></li>`).join("")}<li><svg viewBox="0 0 12 10" aria-hidden="true"><path class="wis-idle" d="M0 5H12"/></svg><span>warp not resident</span></li></ul>
<svg class="wis-chart" data-part="chart" viewBox="0 0 ${CW} ${CH}" role="img" aria-label="${esc(chartLabel(s, v))}">${chartSvg(s, v)}</svg>
<ul class="wis-legend wis-chart-key"><li><svg viewBox="0 0 12 10" aria-hidden="true"><circle class="wis-dot" cx="6" cy="5" r="4"/></svg><span>simulated</span></li><li><svg viewBox="0 0 18 10" aria-hidden="true"><line class="wis-bound" x1="0" x2="18" y1="5" y2="5"/></svg><span>Little's-law bound</span></li></ul>
<dl class="wis-stats" data-part="stats">${statsHtml(s, v)}</dl>
<p class="wis-readout" data-part="readout" aria-live="polite">${esc(readout(s, v))}</p>
<figcaption>A simulation, not a GPU measurement. Each timeline row is one warp and the bottom strip is the scheduler's issue slot. The model is one H100 sub-partition (one warp scheduler, one issue per cycle) running the real sm_90 loop body of each kernel in every resident warp, with a 4-cycle ALU latency, a load latency L (656 cycles measured on an H800) and a memory pipe of β = 3.2 bytes per cycle, the H100 SXM's 3.35 TB/s split over 528 sub-partitions. Each run is measured over cycles ${int(WARM)} to ${int(WARM + MEASURE)}; the chart repeats the run for every W. The bound is Little's law: min(1, W·n/T₁, n·β/D) for n instructions and D bytes per iteration and a single-warp period T₁.</figcaption>
</figure>`;
}

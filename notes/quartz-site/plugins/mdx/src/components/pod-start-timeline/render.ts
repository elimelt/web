// Markup for the pod lifecycle timeline. One horizontal bar per measured pod,
// split into the phases of the chosen preset and drawn from the recorded
// timestamps (kubelet and containerd logs, CRI timestamps, API watch events on
// the same clock). Buttons pick a run and the row order; the table below the
// chart recomputes each phase's quantiles for the rows shown.

import { esc, num } from "../../shared/format";
import { PODS } from "./data";
import { PRESETS, RELIST_MS, ksUniform, phaseStats, quantile, select, segments, total, uniformOrderStat, type Pod, type Preset } from "./model";

export interface Props {
  /** start | exit */
  preset?: string;
  caption?: string;
}

export interface FigState {
  preset: string;
  run: number; // 0 = all runs
  order: "total" | "trial";
}

const W = 640;
const LEFT = 26;
const RIGHT = 12;
const TOP = 8;
const PLOT_H = 300;

export function stateFrom(props: Props): FigState {
  const preset = props.preset && props.preset in PRESETS ? props.preset : "start";
  return { preset, run: 0, order: "total" };
}

const ms = (t: number): string => `${num(t, t < 20 ? 1 : 0)} ms`;

export function rowsFor(s: FigState): { preset: Preset; pods: Pod[] } {
  const preset = PRESETS[s.preset];
  return { preset, pods: select(PODS, s.run, s.order, preset) };
}

export function chartHtml(s: FigState): string {
  const { preset, pods } = rowsFor(s);
  const n = pods.length;
  const rowH = PLOT_H / Math.max(n, 1);
  const x = (t: number) => LEFT + ((W - LEFT - RIGHT) * Math.min(Math.max(t, 0), preset.axisMax)) / preset.axisMax;
  const H = TOP + PLOT_H + 34;
  const parts: string[] = [];
  for (let t = 0; t <= preset.axisMax + 1e-9; t += preset.gridStep) {
    parts.push(`<line class="pst-grid" x1="${x(t).toFixed(1)}" x2="${x(t).toFixed(1)}" y1="${TOP}" y2="${TOP + PLOT_H}"/>`);
    parts.push(`<text class="pst-tick" x="${x(t).toFixed(1)}" y="${TOP + PLOT_H + 13}">${num(t, 0)}</text>`);
  }
  const origin = s.preset === "start" ? "ms since the create request" : "ms since the container's process exited";
  parts.push(`<text class="pst-unit" x="${W - RIGHT}" y="${TOP + PLOT_H + 27}">${esc(origin)}</text>`);
  parts.push(`<text class="pst-ylabel" transform="translate(12 ${TOP + PLOT_H / 2}) rotate(-90)">${n} pods, ${s.order === "total" ? "sorted by total" : "in trial order"}</text>`);
  if (s.preset === "exit") {
    parts.push(`<line class="pst-period" x1="${x(RELIST_MS).toFixed(1)}" x2="${x(RELIST_MS).toFixed(1)}" y1="${TOP}" y2="${TOP + PLOT_H}"/>`);
    parts.push(`<text class="pst-periodlabel" x="${(x(RELIST_MS) - 4).toFixed(1)}" y="${TOP + 10}">relist period</text>`);
  }
  pods.forEach((p, k) => {
    const y = TOP + k * rowH;
    const h = Math.max(rowH - (rowH > 4 ? 1.5 : 0.4), 0.8);
    for (const g of segments(p, preset)) {
      const w = Math.max(0.5, x(g.end) - x(g.start));
      parts.push(`<rect class="pst-${g.key}" x="${x(g.start).toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}"><title>${esc(`run ${p.run}, pod ${p.i}: ${g.key} ${num(g.start, 1)} to ${num(g.end, 1)} ms`)}</title></rect>`);
    }
    for (const [t, label] of preset.marks?.(p) ?? []) {
      const cls = label === "volume mounted" ? "pst-mark-mounted" : "pst-mark-poll";
      parts.push(`<line class="${cls}" x1="${x(t).toFixed(2)}" x2="${x(t).toFixed(2)}" y1="${y.toFixed(2)}" y2="${(y + h).toFixed(2)}"/>`);
    }
  });
  if (s.preset === "exit" && s.order === "total") {
    // The ramp a uniform relist phase would give: k-th smallest of n uniform draws, plus the median report time.
    const report = phaseStats(pods, preset)[1].p50;
    const pts = pods.map((_, k) => `${x(uniformOrderStat(k, n, RELIST_MS) + report).toFixed(1)},${(TOP + (k + 0.5) * rowH).toFixed(1)}`);
    parts.push(`<polyline class="pst-uniform" points="${pts.join(" ")}"/>`);
  }
  return `<svg class="pst-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${preset.title}: one bar per measured pod`)}">${parts.join("")}</svg>`;
}

export function readoutHtml(s: FigState): string {
  const { preset, pods } = rowsFor(s);
  const stats = phaseStats(pods, preset);
  const rows = stats
    .map((st) => `<tr><td><i class="pst-key pst-key-${st.key}"></i>${esc(st.label)}</td><td>${ms(st.p50)}</td><td>${ms(st.p10)} to ${ms(st.p90)}</td></tr>`)
    .join("");
  const totals = pods.map((p) => total(p, preset));
  const tot = { p10: quantile(totals, 0.1), p50: quantile(totals, 0.5), p90: quantile(totals, 0.9) };
  let note = "";
  if (s.preset === "start") {
    const work = quantile(pods.map((p) => p.start1 - p.sandbox0), 0.5);
    const vol = quantile(pods.map((p) => p.sandbox0 - p.add), 0.5);
    note = `The runtime's work (sandbox, create, start) has a median of ${ms(work)}, against ${ms(vol)} of waiting for the volume poll before it starts.`;
  } else {
    const d = ksUniform(pods.map((p) => p.exitPleg), RELIST_MS);
    note = `The relist wait is spread over the 1 s period: its Kolmogorov-Smirnov distance from a uniform distribution on [0, 1000 ms] is ${num(d, 3)} (n = ${pods.length}).`;
  }
  return `<table class="pst-table"><thead><tr><th>phase</th><th>median</th><th>p10 to p90</th></tr></thead><tbody>${rows}<tr class="pst-total"><td>total</td><td>${ms(tot.p50)}</td><td>${ms(tot.p10)} to ${ms(tot.p90)}</td></tr></tbody></table><p class="pst-note">${esc(note)}</p>`;
}

function buttons(s: FigState): string {
  const runs = [0, ...Array.from(new Set(PODS.map((p) => p.run))).sort()];
  const r = runs.map((v) => `<button type="button" data-run="${v}" aria-pressed="${v === s.run}" disabled>${v === 0 ? "all runs" : `run ${v}`}</button>`).join("");
  const o = (["total", "trial"] as const).map((v) => `<button type="button" data-order="${v}" aria-pressed="${v === s.order}" disabled>${v === "total" ? "sorted" : "trial order"}</button>`).join("");
  return `<div class="pst-controls"><span class="pst-group" role="group" aria-label="run">${r}</span><span class="pst-group" role="group" aria-label="row order">${o}</span></div>`;
}

export function legendHtml(s: FigState): string {
  const preset = PRESETS[s.preset];
  const keys = preset.phases.map((ph) => `<span><i class="pst-key pst-key-${ph.key}"></i>${esc(ph.label)}</span>`);
  if (s.preset === "start") {
    keys.push(`<span><i class="pst-key pst-key-mounted"></i>volume mounted</span>`, `<span><i class="pst-key pst-key-poll"></i>second 300 ms volume poll</span>`);
  } else {
    keys.push(`<span><i class="pst-key pst-key-uniform"></i>uniform relist phase (expected)</span>`);
  }
  return keys.join("");
}

export function render(props: Props): string {
  const s = stateFrom(props);
  const preset = PRESETS[s.preset];
  const caption =
    props.caption ??
    (s.preset === "start"
      ? `Measured: ${PODS.length} pods (3 runs of 40) created through the API server on a one-node Kubernetes v1.38.0 cluster with containerd 2.4.2 and runc 1.5.3. Each bar is one pod, split at timestamps from the kubelet and containerd logs and the API watch.`
      : `Measured: the same ${PODS.length} pods, from the container process's exit (containerd's finished_at) to the kubelet's PLEG event and to the API watch event that shows the container terminated.`);
  return `<figure class="pst" data-state="${esc(JSON.stringify(s))}">
<div class="pst-head"><span class="pst-title">${esc(preset.title)}</span>${buttons(s)}</div>
<div data-part="chart">${chartHtml(s)}</div>
<div class="pst-legend" data-part="legend">${legendHtml(s)}</div>
<div class="pst-readout" data-part="readout">${readoutHtml(s)}</div>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

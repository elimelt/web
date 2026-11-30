// Markup for the bottleneck-bounds figure. The build renders the whole figure
// for the preset's measured demands; the client redraws the chart and the
// table from the same functions when the reader edits a demand, the number
// of io workers or the think time.

import { esc, num } from "../../shared/format";
import { CONFIGS, type MeasuredConfig } from "./measured";
import { bounds, mva, rLower, xLower, xUpper, type Network } from "./model";

export interface Props {
  preset?: unknown;
  view?: unknown;
}

export interface Params {
  cpu: number; // ms
  io: number; // ms
  workers: number;
  think: number; // ms
}

export type ViewKind = "x" | "r";

const W = 640;
const H = 300;
const M = { left: 70, right: 16, top: 18, bottom: 48 };
export const NMAX = 24;

export const configFor = (key: unknown): MeasuredConfig => CONFIGS.find((c) => c.key === key) ?? CONFIGS[0];

export const paramsOf = (c: MeasuredConfig): Params => ({ cpu: c.cpu, io: c.io, workers: c.ioWorkers, think: c.think });

export function network(c: MeasuredConfig, p: Params): Network {
  return {
    think: p.think,
    stations: [
      { key: "net", label: "loopback and client", demand: c.net, servers: Infinity },
      { key: "cpu", label: "CPU stage", demand: p.cpu, servers: 1 },
      { key: "io", label: "I/O stage", demand: p.io, servers: p.workers },
    ],
  };
}

const niceStep = (span: number, target: number): number => {
  const raw = span / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
};

/** True when the parameters are the ones the preset was measured with. */
export const matches = (c: MeasuredConfig, p: Params): boolean =>
  Math.abs(p.cpu - c.cpu) < 0.005 && Math.abs(p.io - c.io) < 0.005 && p.workers === c.ioWorkers && Math.abs(p.think - c.think) < 0.05;

export function chart(c: MeasuredConfig, p: Params, kind: ViewKind): string {
  const net = network(c, p);
  const b = bounds(net);
  const curve = mva(net, NMAX);
  const ns = Array.from({ length: NMAX }, (_, i) => i + 1);
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const x = (n: number) => M.left + ((n - 0) / NMAX) * pw;
  const showMeasured = matches(c, p);
  let yTop: number;
  let opt: (n: number) => number;
  let model: (i: number) => number;
  let meas: { n: number; v: number; lo: number; hi: number }[];
  if (kind === "x") {
    opt = (n) => xUpper(b, p.think, n) * 1000;
    model = (i) => curve[i].x * 1000;
    meas = c.points.map((q) => ({ n: q.n, v: q.x, lo: q.xlo, hi: q.xhi }));
    yTop = Math.max(b.xmax * 1000, ...(showMeasured ? meas.map((m) => m.hi) : [0])) * 1.12;
  } else {
    opt = (n) => rLower(b, p.think, n);
    model = (i) => curve[i].r;
    meas = c.points.map((q) => ({ n: q.n, v: q.r, lo: q.rlo, hi: q.rhi }));
    yTop = Math.max(opt(NMAX), curve[NMAX - 1].r, ...(showMeasured ? meas.map((m) => m.hi) : [0])) * 1.08;
  }
  const y = (v: number) => M.top + (1 - Math.min(v, yTop) / yTop) * ph;
  const label = kind === "x" ? "throughput, requests/s" : "response time R, ms";
  const out: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" class="bb-chart" role="img" aria-label="${esc(`${kind === "x" ? "Throughput" : "Response time"} against number of clients: bounds, mean-value analysis and measurements`)}">`,
  ];
  const ys = niceStep(yTop, 5);
  for (let t = 0; t <= yTop + 1e-9; t += ys) {
    out.push(`<line class="bb-grid" x1="${M.left}" x2="${W - M.right}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/>`);
    out.push(`<text class="bb-tick" x="${M.left - 6}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${num(t, ys < 1 ? 1 : 0)}</text>`);
  }
  for (let t = 0; t <= NMAX; t += 4) out.push(`<text class="bb-tick" x="${x(t).toFixed(1)}" y="${H - M.bottom + 20}" text-anchor="middle">${t}</text>`);
  out.push(`<text class="bb-axis" x="${M.left + pw / 2}" y="${H - 6}" text-anchor="middle">clients N</text>`);
  out.push(`<text class="bb-axis" transform="translate(15 ${M.top + ph / 2}) rotate(-90)" text-anchor="middle">${label}</text>`);
  // knee
  if (b.nstar <= NMAX) {
    const xs = x(b.nstar).toFixed(1);
    out.push(`<line class="bb-knee" x1="${xs}" x2="${xs}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    out.push(`<text class="bb-note" x="${(x(b.nstar) + 5).toFixed(1)}" y="${M.top + 12}">N* = ${num(b.nstar, 1)}</text>`);
  }
  // pessimistic throughput bound, shaded region between the two bounds
  if (kind === "x") {
    const up = ns.map((n) => `${x(n).toFixed(1)} ${y(opt(n)).toFixed(1)}`);
    const lo = ns.map((n) => `${x(n).toFixed(1)} ${y(xLower(b, p.think, n) * 1000).toFixed(1)}`).reverse();
    out.push(`<path class="bb-band" d="M${up.join("L")}L${lo.join("L")}Z"/>`);
  }
  // optimistic bound: sample finely so the corner at N* is drawn exactly
  const fine: number[] = [];
  for (let i = 0; i <= 240; i++) fine.push(1 + ((NMAX - 1) * i) / 240);
  if (b.nstar > 1 && b.nstar < NMAX) fine.push(b.nstar);
  fine.sort((a, c2) => a - c2);
  out.push(`<path class="bb-bound" d="${fine.map((n, i) => `${i ? "L" : "M"}${x(n).toFixed(1)} ${y(opt(n)).toFixed(1)}`).join("")}"/>`);
  out.push(`<path class="bb-mva" d="${ns.map((n, i) => `${i ? "L" : "M"}${x(n).toFixed(1)} ${y(model(i)).toFixed(1)}`).join("")}"/>`);
  if (showMeasured) {
    for (const m of meas) {
      const cx = x(m.n).toFixed(1);
      if (m.hi > m.lo) out.push(`<line class="bb-whisker" x1="${cx}" x2="${cx}" y1="${y(m.lo).toFixed(1)}" y2="${y(m.hi).toFixed(1)}"/>`);
      out.push(`<circle class="bb-pt" cx="${cx}" cy="${y(m.v).toFixed(1)}" r="3.6"/>`);
    }
  }
  out.push(`</svg>`);
  return out.join("");
}

export function table(c: MeasuredConfig, p: Params): string {
  const net = network(c, p);
  const b = bounds(net);
  const rows = net.stations
    .map((s) => {
      const delay = !Number.isFinite(s.servers);
      const cap = delay ? "no limit" : num((s.servers / s.demand) * 1000, 0);
      const cls = s.key === b.bottleneck ? ` class="bb-hot"` : "";
      return `<tr${cls}><th scope="row">${esc(s.label)}</th><td>${num(s.demand, 2)}</td><td>${delay ? "delay" : s.servers}</td><td>${cap}</td></tr>`;
    })
    .join("");
  const curve = mva(net, NMAX);
  const last = curve[NMAX - 1];
  const head = `<tr><th scope="col">stage</th><th scope="col">demand D<sub>k</sub>, ms</th><th scope="col">servers</th><th scope="col">ceiling, req/s</th></tr>`;
  const sum =
    `<p class="bb-sum">D = ${num(b.total, 2)} ms, Z = ${num(p.think, 1)} ms. Bottleneck: <strong>${esc(net.stations.find((s) => s.key === b.bottleneck)?.label ?? "none")}</strong>, ` +
    `X<sub>max</sub> = ${num(b.xmax * 1000, 0)} req/s, N* = (D + Z) / D<sub>max</sub> = ${num(b.nstar, 1)}. ` +
    `MVA at N = ${NMAX}: ${num(last.x * 1000, 0)} req/s, R = ${num(last.r, 1)} ms.</p>`;
  return `<table class="bb-table"><thead>${head}</thead><tbody>${rows}</tbody></table>${sum}`;
}

const slider = (name: string, text: string, v: number, min: number, max: number, step: number, digits: number) =>
  `<label class="bb-slider"><span>${text} <output name="${name}-out">${num(v, digits)}</output></span><input type="range" name="${name}" min="${min}" max="${max}" step="${step}" value="${v}" disabled></label>`;

export function render(props: Props): string {
  const c = configFor(props.preset);
  const kind: ViewKind = props.view === "r" ? "r" : "x";
  const p = paramsOf(c);
  const presets = CONFIGS.map(
    (s) => `<button type="button" name="preset-${esc(s.key)}" data-key="${esc(s.key)}" aria-pressed="${s.key === c.key}" disabled>${esc(s.label)}</button>`,
  ).join("");
  const views = (["x", "r"] as const)
    .map((k) => `<button type="button" name="view-${k}" data-view="${k}" aria-pressed="${k === kind}" disabled>${k === "x" ? "throughput" : "response time"}</button>`)
    .join("");
  return `<figure class="bb" data-preset="${esc(c.key)}" data-view="${kind}">
<div class="bb-bar"><div class="bb-choices" role="group" aria-label="Measured configuration">${presets}</div><div class="bb-choices" role="group" aria-label="Plot">${views}</div></div>
<div class="bb-sliders">
${slider("cpu", "CPU demand, ms", p.cpu, 0.5, 8, 0.01, 2)}
${slider("io", "I/O demand, ms", p.io, 1, 20, 0.01, 2)}
${slider("workers", "I/O workers", p.workers, 1, 8, 1, 0)}
${slider("think", "think time Z, ms", p.think, 0, 40, 0.1, 1)}
</div>
<div class="bb-legend"><span class="bb-key bb-key-bound">asymptotic bound</span><span class="bb-key bb-key-mva">MVA prediction</span><span class="bb-key bb-key-pt">measured median (min–max of 3 runs)</span></div>
<div data-part="chart">${chart(c, p, kind)}</div>
<div data-part="table">${table(c, p)}</div>
<figcaption>Bounds and mean-value analysis are computed in the browser from the demands in the table. The measured points come from the Go server described below, run with the preset's demands, and are hidden once a slider moves away from them. In the throughput view, the shaded band lies between the optimistic and pessimistic bounds.</figcaption>
</figure>`;
}

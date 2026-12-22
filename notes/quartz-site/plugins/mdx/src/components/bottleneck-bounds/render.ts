// Markup for the bottleneck-bounds figure, a static figure. Both measured
// configurations of the test server (2 and 4 I/O workers) are drawn on the
// same axes, throughput in one panel and response time in the other: the
// optimistic asymptotic bound and the exact mean-value analysis (MVA) curve
// computed from each configuration's measured demands, and the measured
// medians with their run-to-run range. A table under the panels lists the
// demands, each stage's ceiling and the bottleneck of each configuration.

import { esc, num } from "../../shared/format";
import { CONFIGS, type MeasuredConfig } from "./measured";
import { bounds, mva, rLower, xUpper, type Network } from "./model";

export type ViewKind = "x" | "r";

// One panel; two sit side by side on a page and stack on a phone, so a panel
// is drawn near its own width in viewBox units at both sizes.
export const W = 320;
export const H = 250;
export const M = { left: 48, right: 10, top: 26, bottom: 42 };
export const NMAX = 24;
const COLORS = ["var(--fig-blue)", "var(--fig-orange)"];

export function network(c: MeasuredConfig): Network {
  return {
    think: c.think,
    stations: [
      { key: "net", label: "loopback and client", demand: c.net, servers: Infinity },
      { key: "cpu", label: "CPU stage", demand: c.cpu, servers: 1 },
      { key: "io", label: "I/O stage", demand: c.io, servers: c.ioWorkers },
    ],
  };
}

const niceStep = (span: number, target: number): number => {
  const raw = span / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
};

interface Series {
  c: MeasuredConfig;
  color: string;
  nstar: number;
  bound: (n: number) => number;
  model: number[];
  meas: { n: number; v: number; lo: number; hi: number }[];
}

export function series(kind: ViewKind): Series[] {
  return CONFIGS.map((c, k) => {
    const b = bounds(network(c));
    const curve = mva(network(c), NMAX);
    return {
      c,
      color: COLORS[k % COLORS.length],
      nstar: b.nstar,
      bound: kind === "x" ? (n: number) => xUpper(b, c.think, n) * 1000 : (n: number) => rLower(b, c.think, n),
      model: curve.map((p) => (kind === "x" ? p.x * 1000 : p.r)),
      meas: c.points.map((q) => (kind === "x" ? { n: q.n, v: q.x, lo: q.xlo, hi: q.xhi } : { n: q.n, v: q.r, lo: q.rlo, hi: q.rhi })),
    };
  });
}

export function panel(kind: ViewKind): string {
  const all = series(kind);
  const pw = W - M.left - M.right;
  const ph = H - M.top - M.bottom;
  const x = (n: number) => M.left + (n / NMAX) * pw;
  const top = Math.max(...all.flatMap((s) => [s.bound(NMAX), ...s.model, ...s.meas.map((m) => m.hi)])) * 1.06;
  const ys = niceStep(top, 5);
  const yTop = Math.ceil(top / ys - 1e-9) * ys;
  const y = (v: number) => M.top + (1 - Math.min(v, yTop) / yTop) * ph;
  const title = kind === "x" ? "Throughput, requests/s" : "Response time R, ms";
  const out: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" class="bb-chart" role="img" aria-label="${esc(`${title} against number of clients for 2 and 4 I/O workers: asymptotic bound, mean-value analysis and measurements`)}">`,
    `<text class="bb-title" x="${M.left}" y="15">${title}</text>`,
  ];
  for (let t = 0; t <= yTop + 1e-9; t += ys) {
    out.push(`<line class="bb-grid" x1="${M.left}" x2="${W - M.right}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/>`);
    out.push(`<text class="bb-tick" x="${M.left - 5}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${num(t, ys < 1 ? 1 : 0)}</text>`);
  }
  // The x labels start at 4: a "0" there would sit on the y axis's "0".
  for (let t = 4; t <= NMAX; t += 4) out.push(`<text class="bb-tick" x="${x(t).toFixed(1)}" y="${H - M.bottom + 16}" text-anchor="middle">${t}</text>`);
  out.push(`<text class="bb-axis" x="${M.left + pw / 2}" y="${H - 6}" text-anchor="middle">clients N</text>`);
  // The knee of each configuration, labelled at two heights so close knees stay readable.
  all.forEach((s, k) => {
    if (s.nstar > NMAX) return;
    const xs = x(s.nstar).toFixed(1);
    const label = kind === "x" ? M.top + ph - 8 - k * 15 : M.top + 12 + k * 15;
    out.push(`<line class="bb-knee" style="--c:${s.color}" x1="${xs}" x2="${xs}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    out.push(`<text class="bb-note" style="--c:${s.color}" x="${(x(s.nstar) + 4).toFixed(1)}" y="${label}">N* = ${num(s.nstar, 1)}</text>`);
  });
  for (const s of all) {
    // Sample the bound finely so its corner at N* is drawn exactly.
    const fine: number[] = [];
    for (let i = 0; i <= 230; i++) fine.push(1 + ((NMAX - 1) * i) / 230);
    if (s.nstar > 1 && s.nstar < NMAX) fine.push(s.nstar);
    fine.sort((a, b) => a - b);
    const g: string[] = [`<g class="bb-series" style="--c:${s.color}">`];
    g.push(`<path class="bb-bound" d="${fine.map((n, i) => `${i ? "L" : "M"}${x(n).toFixed(1)} ${y(s.bound(n)).toFixed(1)}`).join("")}"/>`);
    g.push(`<path class="bb-mva" d="${s.model.map((v, i) => `${i ? "L" : "M"}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`).join("")}"/>`);
    for (const m of s.meas) {
      const cx = x(m.n).toFixed(1);
      if (m.hi > m.lo) g.push(`<line class="bb-whisker" x1="${cx}" x2="${cx}" y1="${y(m.lo).toFixed(1)}" y2="${y(m.hi).toFixed(1)}"/>`);
      const tip = `${s.c.label}, N = ${m.n}: measured ${num(m.v, 1)} (${num(m.lo, 1)} to ${num(m.hi, 1)} over 3 runs), MVA ${num(s.model[m.n - 1], 1)}`;
      g.push(`<circle class="bb-pt" cx="${cx}" cy="${y(m.v).toFixed(1)}" r="3.2"><title>${esc(tip)}</title></circle>`);
    }
    g.push(`</g>`);
    out.push(g.join(""));
  }
  out.push(`</svg>`);
  return out.join("");
}

export function table(): string {
  const nets = CONFIGS.map((c) => ({ c, net: network(c), b: bounds(network(c)) }));
  const head =
    `<tr><th scope="col" rowspan="2">stage</th>${nets.map(({ c }, k) => `<th scope="colgroup" colspan="2" style="--c:${COLORS[k]}"><i></i>${esc(c.label)}</th>`).join("")}</tr>` +
    `<tr>${nets.map(() => `<th scope="col">D<sub>k</sub>, ms</th><th scope="col">ceiling, req/s</th>`).join("")}</tr>`;
  const rows = nets[0].net.stations
    .map((st, i) => {
      const cells = nets
        .map(({ net, b }) => {
          const s = net.stations[i];
          const delay = !Number.isFinite(s.servers);
          const hot = s.key === b.bottleneck ? ` class="bb-hot"` : "";
          const servers = delay ? "" : s.servers > 1 ? ` / ${s.servers}` : "";
          return `<td${hot}>${num(s.demand, 2)}${servers}</td><td${hot}>${delay ? "none" : num((s.servers / s.demand) * 1000, 0)}</td>`;
        })
        .join("");
      return `<tr><th scope="row">${esc(st.label)}</th>${cells}</tr>`;
    })
    .join("");
  const foot = `<tr><th scope="row">think time Z</th>${nets.map(({ c }) => `<td>${num(c.think, 1)}</td><td></td>`).join("")}</tr>`;
  const sums = nets
    .map(({ c, net, b }) => {
      const last = c.points[c.points.length - 1];
      const st = net.stations.find((s) => s.key === b.bottleneck)!;
      return `<li><strong>${esc(c.label)}</strong>: bottleneck ${esc(st.label)}, X<sub>max</sub> = ${num(b.xmax * 1000, 0)} req/s, N* = ${num(b.nstar, 1)}; measured ${num(last.x, 0)} req/s at N = ${last.n}.</li>`;
    })
    .join("");
  return `<table class="bb-table"><thead>${head}</thead><tbody>${rows}${foot}</tbody></table><ul class="bb-sum">${sums}</ul>`;
}

export function render(): string {
  const keys = CONFIGS.map((c, k) => `<span class="bb-key bb-key-config" style="--c:${COLORS[k]}">${esc(c.label)}</span>`).join("");
  return `<figure class="bb">
<div class="bb-legend">${keys}<span class="bb-key bb-key-bound">asymptotic bound</span><span class="bb-key bb-key-mva">MVA prediction</span><span class="bb-key bb-key-pt">measured median, range of 3 runs</span></div>
<div class="bb-panels">${panel("x")}${panel("r")}</div>
${table()}
<figcaption>Bounds and MVA curves are computed from the measured demands in the table; the dots are the Go test server's measurements with those demands. The bottleneck stage of each configuration is shaded. Each stage's ceiling is m<sub>k</sub>/D<sub>k</sub>, its servers over its demand.</figcaption>
</figure>`;
}

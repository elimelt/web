// Markup for the pool-compare figure, a static figure built at build time:
// small multiples of response time against load for c separate queues, one
// shared queue and one fast server, one row per service distribution and one
// column per statistic (mean, p99). Each panel draws the exact formulas where
// they exist, one seeded simulation sweep everywhere, and the UDP server's
// measured runs where there are any.

import { esc, num } from "../../shared/format";
import { MEASURED, MEASURED_SERVERS, type MeasuredLoad } from "./data";
import { ARMS, type Arm, exactMean, exactQuantile, LOADS, SERVICES, type Service, serviceFor, type SimResult, sweep } from "./model";

export interface Props {
  servers?: unknown;
  seed?: unknown;
}

export type Metric = "mean" | "p99";
export const METRICS: readonly Metric[] = ["mean", "p99"];

/** Every panel uses this many servers, the count the UDP server was measured with. */
export const SERVERS = MEASURED_SERVERS;

const W = 320;
const H = 230;
const M = { left: 44, right: 8, top: 8, bottom: 40 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

export const armName = (arm: Arm, c: number): string =>
  arm === "separate" ? `${c} servers, separate queues` : arm === "shared" ? `${c} servers, one shared queue` : `1 server, ${c}× as fast`;

/** The exact value of a statistic, or null where no closed form applies. */
export function exact(arm: Arm, svc: Service, c: number, rho: number, metric: Metric): number | null {
  if (metric === "mean") return arm === "shared" && svc.key !== "exp" ? null : exactMean(arm, c, rho, svc.cv2);
  return svc.key === "exp" ? exactQuantile(arm, c, rho, 0.99) : null;
}

export const measuredFor = (svc: Service, c: number): MeasuredLoad[] => (c === MEASURED_SERVERS ? MEASURED[svc.key] ?? [] : []);

function logTicks(lo: number, hi: number): number[] {
  const major: number[] = [];
  for (let e = Math.round(Math.log10(lo)); e <= Math.round(Math.log10(hi)); e++) major.push(10 ** e);
  return major;
}

const serviceTitle = (svc: Service): string => (svc.key === "exp" ? "Exponential service" : `Bimodal, ${svc.label} (C² = ${num(svc.cv2, 1)})`);

/** One panel: the statistic against load for the three arrangements. */
export function panel(svc: Service, metric: Metric, sim: SimResult[], c = SERVERS): string {
  const meas = measuredFor(svc, c);
  const vals: number[] = [];
  for (const r of sim) for (const a of ARMS) vals.push(r[a][metric]);
  for (const l of meas) for (const a of ARMS) for (const run of l.runs[a]) vals.push(run[metric]);
  const lo = 10 ** Math.floor(Math.log10(Math.min(...vals) * 0.95));
  const hi = 10 ** Math.ceil(Math.log10(Math.max(...vals) * 1.05));
  const x = (rho: number) => M.left + rho * PW;
  const y = (v: number) => M.top + (1 - (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * PH;
  const out: string[] = [];
  for (const t of logTicks(lo, hi)) {
    const yy = y(t).toFixed(1);
    out.push(`<line class="poolq-grid" x1="${M.left}" x2="${W - M.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="poolq-tick" x="${M.left - 5}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${t >= 1 ? String(t) : num(t, Math.round(-Math.log10(t)))}</text>`);
  }
  for (let t = 0; t <= 10; t += 2) out.push(`<text class="poolq-tick" x="${x(t / 10).toFixed(1)}" y="${H - M.bottom + 16}" text-anchor="middle">${num(t / 10, 1)}</text>`);
  out.push(`<text class="poolq-axis" x="${M.left + PW / 2}" y="${H - 6}" text-anchor="middle">utilization ρ</text>`);
  out.push(`<text class="poolq-axis" transform="translate(12 ${M.top + PH / 2}) rotate(-90)" text-anchor="middle">${metric}, in E[S]</text>`);
  for (const a of ARMS) {
    const pts: string[] = [];
    for (let i = 0; i < 95; i++) {
      const rho = 0.02 + i * 0.01;
      const v = exact(a, svc, c, rho, metric);
      if (v === null || v > hi) break;
      if (v >= lo) pts.push(`${x(rho).toFixed(1)} ${y(v).toFixed(1)}`);
    }
    if (pts.length > 1) out.push(`<path class="poolq-line poolq-${a}" d="M${pts.join("L")}"/>`);
  }
  for (const a of ARMS)
    for (const l of meas)
      for (const run of l.runs[a]) {
        const v = run[metric];
        out.push(`<rect class="poolq-meas poolq-${a}" x="${(x(l.rho) - 4).toFixed(1)}" y="${(y(v) - 4).toFixed(1)}" width="8" height="8"/>`);
      }
  for (const a of ARMS)
    sim.forEach((r, i) => out.push(`<circle class="poolq-dot poolq-${a}" cx="${x(LOADS[i]).toFixed(1)}" cy="${y(r[a][metric]).toFixed(1)}" r="2.8"/>`));
  const what = metric === "mean" ? "Mean" : "99th percentile";
  const has = [exact("shared", svc, c, 0.5, metric) !== null || exact("fast", svc, c, 0.5, metric) !== null ? "exact lines" : "", "simulation dots", meas.length ? "measured runs" : ""].filter(Boolean);
  const label = `${what} response time against load, log scale, ${serviceTitle(svc).toLowerCase()}: ${ARMS.map((a) => armName(a, c)).join(", ")}; ${has.join(", ")}.`;
  const title = `<div class="poolq-head"><b>${esc(serviceTitle(svc))}</b>, ${metric}</div>`;
  return `<div class="poolq-panel">${title}<svg viewBox="0 0 ${W} ${H}" class="poolq-chart" role="img" aria-label="${esc(label)}">${out.join("")}</svg></div>`;
}

export const legend = (c: number): string =>
  ARMS.map((a) => `<span class="poolq-key poolq-${a}"><span class="poolq-sw poolq-${a}"></span>${esc(armName(a, c))}</span>`).join("");

const MARKS = `<span class="poolq-mk poolq-mk-line">exact formula</span><span class="poolq-mk poolq-mk-dot">simulation</span><span class="poolq-mk poolq-mk-sq">measured run</span>`;

/** The simulation sweep for each service, seeded as the panels use it. */
export function sweeps(c = SERVERS, seed = 1): Record<string, SimResult[]> {
  return Object.fromEntries(SERVICES.map((s) => [s.key, sweep(s, c, seed)]));
}

export function render(props: Props = {}): string {
  const seed = typeof props.seed === "number" && props.seed > 0 ? Math.floor(props.seed) : 1;
  const sim = sweeps(SERVERS, seed);
  const panels = SERVICES.flatMap((s) => METRICS.map((m) => panel(s, m, sim[s.key])));
  const have = Object.entries(MEASURED)
    .map(([k, ls]) => `${serviceFor(k).label} at ρ = ${ls.map((m) => num(m.rho, 1)).join(", ")}`)
    .join("; ");
  return `<figure class="poolq">
<div class="poolq-legend">${legend(SERVERS)}</div>
<div class="poolq-marks" aria-hidden="true">${MARKS}</div>
<div class="poolq-panels">${panels.join("")}</div>
<figcaption>Simulation and measurement, ${SERVERS} servers. Poisson arrivals at rate cρ and the same job sizes for all three arrangements; separate queues receive each job at a server chosen uniformly at random. Response time is in units of one slow server's mean service time E[S], on a log scale; each panel has its own scale. Lines are exact (M/M/1, Erlang C for M/M/c, and Pollaczek-Khinchine means for a single server); with bimodal service the shared queue and every p99 have no closed form and show the simulation only. Each dot is one seeded run of 100,000 jobs (seed ${seed}), so at high load it scatters about the exact value: at ρ = 0.9 with exponential service, seeds 1 to 20 put the p99s between 23% below and 37% above their exact values and the means between 9.5% below and 17% above. Squares are runs of the UDP server described below (${esc(have)}); they sit above the lines by the loopback delay and a per-request overhead of about 11 µs, which matters most for the fast server.</figcaption>
</figure>`;
}

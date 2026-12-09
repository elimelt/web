// Markup for the pool-compare figure: mean or p99 response time against load
// for c separate queues, one shared queue and one fast server, from the exact
// formulas where they exist and from a seeded simulation everywhere, with the
// UDP server's measured runs where they match the selection. The client
// redraws with the same functions.

import { esc, num } from "../../shared/format";
import { MEASURED, MEASURED_SERVERS, type MeasuredLoad } from "./data";
import {
  ARMS,
  type Arm,
  exactMean,
  exactQuantile,
  exactWaitProb,
  LOADS,
  SERVER_COUNTS,
  SERVICES,
  type Service,
  serversFor,
  serviceFor,
  type SimResult,
  sweep,
} from "./model";

export interface Props {
  servers?: unknown;
  dist?: unknown;
  metric?: unknown;
  load?: unknown;
  seed?: unknown;
}

export type Metric = "mean" | "p99";
export const METRICS: readonly { key: Metric; label: string }[] = [
  { key: "mean", label: "mean" },
  { key: "p99", label: "p99" },
];
export const metricFor = (m: unknown): Metric => (m === "p99" ? "p99" : "mean");

export interface State {
  c: number;
  svc: Service;
  metric: Metric;
  sel: number;
  seed: number;
}

const W = 640;
const H = 340;
const M = { left: 68, right: 14, top: 12, bottom: 50 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

export const armName = (arm: Arm, c: number): string =>
  arm === "separate" ? `${c} servers, separate queues` : arm === "shared" ? `${c} servers, one shared queue` : `1 server, ${c}× as fast`;
const shortName: Record<Arm, string> = { separate: "separate", shared: "shared", fast: "fast" };

/** The exact value of a statistic, or null where no closed form applies. */
export function exact(arm: Arm, svc: Service, c: number, rho: number, metric: Metric): number | null {
  if (metric === "mean") return arm === "shared" && svc.key !== "exp" ? null : exactMean(arm, c, rho, svc.cv2);
  return svc.key === "exp" ? exactQuantile(arm, c, rho, 0.99) : null;
}

export const measuredFor = (svc: Service, c: number): MeasuredLoad[] => (c === MEASURED_SERVERS ? MEASURED[svc.key] ?? [] : []);

const fmt = (v: number): string => num(v, v < 10 ? 2 : v < 100 ? 1 : 0);

function logTicks(lo: number, hi: number): { major: number[]; minor: number[] } {
  const major: number[] = [];
  const minor: number[] = [];
  for (let e = Math.round(Math.log10(lo)); e <= Math.round(Math.log10(hi)); e++) {
    major.push(10 ** e);
    if (10 ** e < hi) minor.push(2 * 10 ** e, 5 * 10 ** e);
  }
  return { major, minor };
}

export function chart(st: State, sim: SimResult[]): string {
  const { c, svc, metric, sel } = st;
  const meas = measuredFor(svc, c);
  const vals: number[] = [];
  for (const r of sim) for (const a of ARMS) vals.push(r[a][metric]);
  for (const l of meas) for (const a of ARMS) for (const run of l.runs[a]) vals.push(run[metric]);
  const lo = 10 ** Math.floor(Math.log10(Math.min(...vals) * 0.95));
  const hi = 10 ** Math.ceil(Math.log10(Math.max(...vals) * 1.05));
  const x = (rho: number) => M.left + rho * PW;
  const y = (v: number) => M.top + (1 - (Math.log10(v) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo))) * PH;
  const out: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" class="poolq-chart" role="img" aria-label="${esc(
      `${metric === "mean" ? "Mean" : "99th percentile"} response time against load, on a log scale, for ${c} separate queues, one shared queue of ${c} servers and one server ${c} times as fast, with ${svc.label === "exponential" ? "exponential" : `bimodal (${svc.label})`} service`,
    )}">`,
  ];
  const sx = x(LOADS[sel]);
  out.push(`<rect class="poolq-sel" x="${(sx - 8).toFixed(1)}" y="${M.top}" width="16" height="${PH}"/>`);
  const { major, minor } = logTicks(lo, hi);
  for (const t of minor) out.push(`<line class="poolq-grid poolq-minor" x1="${M.left}" x2="${W - M.right}" y1="${y(t).toFixed(1)}" y2="${y(t).toFixed(1)}"/>`);
  for (const t of major) {
    const yy = y(t).toFixed(1);
    out.push(`<line class="poolq-grid" x1="${M.left}" x2="${W - M.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="poolq-tick" x="${M.left - 6}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${t >= 1 ? String(t) : num(t, Math.round(-Math.log10(t)))}</text>`);
  }
  for (let t = 0; t <= 10; t += 2) out.push(`<text class="poolq-tick" x="${x(t / 10).toFixed(1)}" y="${H - M.bottom + 21}" text-anchor="middle">${num(t / 10, 1)}</text>`);
  out.push(`<text class="poolq-axis" x="${M.left + PW / 2}" y="${H - 5}" text-anchor="middle">utilization ρ (same for every arrangement)</text>`);
  out.push(`<text class="poolq-axis" transform="translate(16 ${M.top + PH / 2}) rotate(-90)" text-anchor="middle">${metric === "mean" ? "mean" : "p99"} response, in E[S]</text>`);
  for (const a of ARMS) {
    const pts: string[] = [];
    for (let i = 0; i < 95; i++) {
      const rho = 0.02 + i * 0.01;
      const v = exact(a, svc, c, rho, metric);
      if (v === null) break;
      if (v > hi) break;
      if (v >= lo) pts.push(`${x(rho).toFixed(1)} ${y(v).toFixed(1)}`);
    }
    if (pts.length > 1) out.push(`<path class="poolq-line poolq-${a}" d="M${pts.join("L")}"/>`);
  }
  for (const a of ARMS) {
    for (const l of meas) {
      for (const run of l.runs[a]) {
        const v = run[metric];
        out.push(`<rect class="poolq-meas poolq-${a}" x="${(x(l.rho) - 4.5).toFixed(1)}" y="${(y(v) - 4.5).toFixed(1)}" width="9" height="9"/>`);
      }
    }
  }
  for (const a of ARMS) {
    sim.forEach((r, i) => {
      out.push(`<circle class="poolq-dot poolq-${a}" cx="${x(LOADS[i]).toFixed(1)}" cy="${y(r[a][metric]).toFixed(1)}" r="3"/>`);
    });
  }
  out.push(`</svg>`);
  return out.join("");
}

export function readout(st: State, sim: SimResult[]): string {
  const { c, svc, sel } = st;
  const rho = LOADS[sel];
  const r = sim[sel];
  const cell = (main: string, sub: string) => `<td><span class="poolq-v">${main}</span><span class="poolq-sub">${sub}</span></td>`;
  const rows = ARMS.map((a) => {
    const em = exact(a, svc, c, rho, "mean");
    const ep = exact(a, svc, c, rho, "p99");
    // P(wait) = ρ holds for any M/G/1 queue (Poisson arrivals see time averages),
    // so only the shared queue under non-exponential service lacks a formula.
    const ew = svc.key === "exp" || a !== "shared" ? exactWaitProb(a, c, rho) : null;
    const ex = (v: number | null, f: (v: number) => string) => (v === null ? "no formula" : `exact ${f(v)}`);
    const pct = (v: number) => `${Math.round(100 * v)}%`;
    return `<tr><th scope="row"><span class="poolq-sw poolq-${a}"></span>${shortName[a]}</th>${cell(fmt(r[a].mean), ex(em, fmt))}${cell(fmt(r[a].p99), ex(ep, fmt))}${cell(pct(r[a].waited), ex(ew, pct))}</tr>`;
  }).join("");
  return `<table class="poolq-table"><thead><tr><th scope="col">ρ = ${num(rho, 2)}</th><th scope="col">mean</th><th scope="col">p99</th><th scope="col">waited</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function measuredLine(st: State): string {
  const { c, svc, sel } = st;
  const rho = LOADS[sel];
  const l = measuredFor(svc, c).find((m) => Math.abs(m.rho - rho) < 1e-9);
  if (!l) {
    const have = Object.entries(MEASURED)
      .map(([k, ls]) => `${serviceFor(k).label} at ${ls.map((m) => num(m.rho, 1)).join(", ")}`)
      .join("; ");
    return have ? `Measured on the UDP server with ${MEASURED_SERVERS} servers only: ${esc(have)}.` : "";
  }
  const span = (a: Arm) => {
    const v = l.runs[a].map((x) => x.mean);
    return `${fmt(Math.min(...v))} to ${fmt(Math.max(...v))}`;
  };
  return `Measured on the UDP server, mean over ${l.runs.separate.length} runs: separate ${span("separate")}, shared ${span("shared")}, fast ${span("fast")}.`;
}

export const simKey = (st: State): string => `${st.svc.key}/${st.c}/${st.seed}`;
const simCache = new Map<string, SimResult[]>();
export const cachedSim = (st: State): SimResult[] | undefined => simCache.get(simKey(st));
export function storeSim(st: State, s: SimResult[]): void {
  if (simCache.size > 24) simCache.clear();
  simCache.set(simKey(st), s);
}
/** The sweep for a state, computed at once (build time and tests). */
export function simFor(st: State): SimResult[] {
  let s = cachedSim(st);
  if (!s) {
    s = sweep(st.svc, st.c, st.seed);
    storeSim(st, s);
  }
  return s;
}

/** The slider's accessible value: the load itself, not the slider's index. */
export const loadText = (sel: number): string => `ρ = ${num(LOADS[sel], 2)}`;

/**
 * The key to the mark shapes. A shape the chart does not draw in this state
 * (no exact p99 line under bimodal service, no measured runs except at 4
 * servers) is greyed out and hidden from assistive technology, keeping its place.
 */
export function marks(st: State): string {
  const lines = st.metric === "mean" || st.svc.key === "exp";
  const squares = measuredFor(st.svc, st.c).length > 0;
  const mk = (cls: string, text: string, on: boolean) =>
    `<span class="poolq-mk ${cls}${on ? "" : " poolq-mk-off"}"${on ? "" : ' aria-hidden="true"'}>${text}</span>`;
  return mk("poolq-mk-line", "exact formula", lines) + mk("poolq-mk-dot", "simulation", true) + mk("poolq-mk-sq", "measured run", squares);
}

export const legend = (c: number): string =>
  ARMS.map((a) => `<span class="poolq-key poolq-${a}"><span class="poolq-sw poolq-${a}"></span>${esc(armName(a, c))}</span>`).join("");

export const seedLine = (seed: number, done = LOADS.length): string =>
  done < LOADS.length ? `Simulating seed ${seed}: load ${done + 1} of ${LOADS.length}…` : `Simulation seed ${seed}, 100,000 jobs per load.`;

export function initialState(props: Props): State {
  const want = typeof props.load === "number" ? props.load : 0.9;
  let sel = 0;
  LOADS.forEach((l, i) => {
    if (Math.abs(l - want) < Math.abs(LOADS[sel] - want)) sel = i;
  });
  const seed = typeof props.seed === "number" && props.seed > 0 ? Math.floor(props.seed) : 1;
  return { c: serversFor(props.servers), svc: serviceFor(props.dist), metric: metricFor(props.metric), sel, seed };
}

export function render(props: Props): string {
  const st = initialState(props);
  const sim = simFor(st);
  const group = (label: string, items: { key: string; label: string }[], attr: string, on: string) =>
    `<div class="poolq-choices" role="group" aria-label="${label}"><span class="poolq-glabel">${label}</span>${items
      .map((s) => `<button type="button" data-${attr}="${esc(s.key)}" aria-pressed="${s.key === on}" disabled>${esc(s.label)}</button>`)
      .join("")}</div>`;
  const servers = SERVER_COUNTS.map((n) => ({ key: String(n), label: String(n) }));
  return `<figure class="poolq" data-servers="${st.c}" data-dist="${st.svc.key}" data-metric="${st.metric}" data-seed="${st.seed}">
<div class="poolq-bar">${group("servers", servers, "servers", String(st.c))}${group("service", [...SERVICES], "dist", st.svc.key)}${group("show", [...METRICS], "metric", st.metric)}</div>
<div class="poolq-legend" data-part="legend">${legend(st.c)}</div>
<div class="poolq-marks" data-part="marks">${marks(st)}</div>
<div data-part="chart">${chart(st, sim)}</div>
<label class="poolq-slider"><span>Load in the table: ρ = <output name="load-out">${num(LOADS[st.sel], 2)}</output></span><input type="range" name="load" min="0" max="${LOADS.length - 1}" step="1" value="${st.sel}" aria-valuetext="${loadText(st.sel)}" autocomplete="off" disabled></label>
<div data-part="readout" aria-live="polite">${readout(st, sim)}</div>
<p class="poolq-meas-line" data-part="measured">${measuredLine(st)}</p>
<div class="poolq-foot"><button type="button" name="reseed" disabled>New seed</button><span data-part="seed">${seedLine(st.seed)}</span></div>
<figcaption>Simulation: Poisson arrivals at rate cρ and the same job sizes for all three arrangements; separate queues receive each job at a server chosen uniformly at random. Response time is in units of one slow server's mean service time E[S], on a log scale. Lines are exact (M/M/1, Erlang C for M/M/c, and Pollaczek-Khinchine means for a single server); with bimodal service the shared queue and every p99 have no closed form and show the simulation only. Squares are runs of the UDP server described below, shown for 4 servers; they sit above the lines by the loopback delay and a per-request overhead of about 11 µs, which matters most for the fast server. Each dot is one seeded run of 100,000 jobs, so at high load it scatters about the exact line: at ρ = 0.9 with 4 servers and exponential service, seeds 1 to 20 put the p99s between 23% below and 37% above their exact values and the means between 9.5% below and 17% above. New seed draws another run.</figcaption>
</figure>`;
}

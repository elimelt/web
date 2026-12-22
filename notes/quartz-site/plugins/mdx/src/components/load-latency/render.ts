// Markup for the load-latency figure, a static grid of small charts: one row
// per service-time distribution and one column per statistic, each with the
// measured runs of the test server against offered load and the M/G/1 FCFS
// prediction computed by model.ts at build time.

import { esc, num } from "../../shared/format";
import { MEASURED, type MeasuredLoad } from "./data";
import { curve, meanResponse, responseQuantiles, SERVICES, serviceFor, STATS, statFor, type Service, type Stat } from "./model";

export interface Props {
  dists?: unknown;
  stats?: unknown;
}

export const W = 320;
export const H = 210;
const M = { left: 44, right: 10, top: 12, bottom: 40 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;

/** Loads at which the model curve is drawn. */
export const RHOS: number[] = Array.from({ length: 99 }, (_, i) => 0.01 + i * 0.01);

/** The model's value of a statistic at one load, in ms (mean service time 1 ms). */
export function predict(svc: Service, stat: Stat, rho: number): number {
  return stat.q === null ? meanResponse(svc, rho) : responseQuantiles(svc, rho, [stat.q])[0];
}

export const loadsFor = (svc: Service): MeasuredLoad[] => MEASURED[svc.key] ?? [];

const statOf = (run: MeasuredLoad["runs"][number], stat: Stat): number => run[stat.key as "mean" | "p50" | "p99" | "p999"];

const niceStep = (span: number, target: number): number => {
  const raw = span / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? 10 * p;
};

/** The top of a panel's y axis: the largest measured run or the prediction at 0.95, rounded up to a tick. */
export function yTopFor(svc: Service, stat: Stat): { top: number; step: number } {
  const measured = loadsFor(svc).flatMap((l) => l.runs.map((r) => statOf(r, stat)));
  const top = Math.max(predict(svc, stat, 0.95), ...measured) * 1.05;
  const step = niceStep(top, 4);
  return { top: Math.ceil(top / step) * step, step };
}

export function panel(svc: Service, stat: Stat): string {
  const loads = loadsFor(svc);
  const { top: yTop, step: ystep } = yTopFor(svc, stat);
  const x = (rho: number) => M.left + rho * PW;
  const y = (v: number) => M.top + (1 - v / yTop) * PH;
  const out: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" class="ll-chart" role="img" aria-label="${esc(
      `${stat.label} response time against offered load for ${svc.label} service: ${loads.length * (loads[0]?.runs.length ?? 0)} measured runs and the M/G/1 prediction`,
    )}">`,
  ];
  for (let t = 0; t <= yTop + 1e-9; t += ystep) {
    const yy = y(t).toFixed(1);
    out.push(`<line class="ll-grid" x1="${M.left}" x2="${W - M.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="ll-tick" x="${M.left - 5}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${num(t, Number.isInteger(ystep) ? 0 : 1)}</text>`);
  }
  for (const t of [0, 0.5, 1]) {
    out.push(`<text class="ll-tick" x="${x(t).toFixed(1)}" y="${H - M.bottom + 16}" text-anchor="middle">${num(t, 1)}</text>`);
  }
  out.push(`<line class="ll-cap" x1="${x(1)}" x2="${x(1)}" y1="${M.top}" y2="${H - M.bottom}"/>`);
  out.push(`<text class="ll-axis" x="${M.left + PW / 2}" y="${H - 6}" text-anchor="middle">offered load ρ</text>`);
  out.push(`<text class="ll-axis" transform="translate(12 ${M.top + PH / 2}) rotate(-90)" text-anchor="middle">ms</text>`);
  // model curve, stopped where it leaves the plot
  const vals = curve(svc, stat, RHOS);
  const pts: string[] = [];
  for (let i = 0; i < RHOS.length; i++) {
    if (vals[i] > yTop) {
      const j = i - 1;
      if (j >= 0) {
        const f = (yTop - vals[j]) / (vals[i] - vals[j]);
        pts.push(`${x(RHOS[j] + f * (RHOS[i] - RHOS[j])).toFixed(1)} ${y(yTop).toFixed(1)}`);
      }
      break;
    }
    pts.push(`${x(RHOS[i]).toFixed(1)} ${y(vals[i]).toFixed(1)}`);
  }
  out.push(`<path class="ll-model" d="M${pts.join("L")}"/>`);
  for (const l of loads) {
    l.runs.forEach((r, i) => {
      const cx = x(l.rho) + (i - (l.runs.length - 1) / 2) * 3;
      out.push(`<circle class="ll-pt" cx="${cx.toFixed(1)}" cy="${y(statOf(r, stat)).toFixed(1)}" r="2.6"/>`);
    });
  }
  out.push(`</svg>`);
  return out.join("");
}

/** Comma lists of keys from a prop, falling back to the given defaults. */
function pick<T extends { key: string }>(prop: unknown, all: readonly T[], fallback: string[], find: (k: unknown) => T): T[] {
  const keys = typeof prop === "string" ? prop.split(",").map((s) => s.trim()) : fallback;
  const got = keys.filter((k, i, a) => all.some((x) => x.key === k) && a.indexOf(k) === i).map(find);
  return got.length ? got : fallback.map(find);
}

export function render(props: Props = {}): string {
  const svcs = pick(props.dists, SERVICES, ["const", "exp", "bimodal"], serviceFor);
  const stats = pick(props.stats, STATS, ["p50", "p99"], statFor);
  const head = stats.map((s) => `<p class="ll-col" aria-hidden="true">${esc(s.label)}</p>`).join("");
  const rows = svcs
    .map(
      (svc) =>
        `<p class="ll-row">${esc(svc.label)} service, C<sub>s</sub><sup>2</sup> = ${num(svc.cs2, 2).replace(/\.?0+$/, "")}</p>` +
        stats.map((stat) => `<div class="ll-cell"><p class="ll-sub" aria-hidden="true">${esc(stat.label)}</p>${panel(svc, stat)}</div>`).join(""),
    )
    .join("");
  return `<figure class="ll" style="--ll-cols: ${stats.length}">
<div class="ll-legend"><span class="ll-key ll-key-model">M/G/1 prediction</span><span class="ll-key ll-key-pt">measured, one dot per run</span><span class="ll-key ll-key-cap">capacity, ρ = 1</span></div>
<div class="ll-grid-panels">${head}${rows}</div>
<figcaption>Response time in ms of the single-threaded test server (mean service time 1 ms) against offered load ρ = λ·E[S]. Each dot is one 12-second (20-second below load 0.45) run with its first 2 seconds dropped, with response time measured from the request's scheduled send time. The line is the M/G/1 first-come first-served prediction for the drawn service-time distribution, computed at build time; it includes no overhead outside the drawn service time. Each panel has its own vertical scale.</figcaption>
</figure>`;
}

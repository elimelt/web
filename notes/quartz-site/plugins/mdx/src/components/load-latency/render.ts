// Markup for the load-latency figure: measured response-time statistics of the
// test server against offered load, with the M/G/1 FCFS prediction computed
// by model.ts. The build renders the figure for its starting selection; the
// client redraws the chart and the readout from the same functions.

import { esc, num } from "../../shared/format";
import { MEASURED, type MeasuredLoad } from "./data";
import { curve, meanResponse, responseQuantiles, SERVICES, serviceFor, STATS, statFor, type Service, type Stat } from "./model";

export interface Props {
  dist?: unknown;
  stat?: unknown;
  load?: unknown;
}

const W = 640;
const H = 330;
const M = { left: 68, right: 18, top: 16, bottom: 54 };
const PW = W - M.left - M.right;
const PH = H - M.top - M.bottom;
const XMAX = 1.0;

/** Loads at which the model curve is drawn. */
const RHOS: number[] = Array.from({ length: 99 }, (_, i) => 0.01 + i * 0.01);

const cache = new Map<string, number[]>();
function modelCurve(svc: Service, stat: Stat): number[] {
  const key = `${svc.key}/${stat.key}`;
  let c = cache.get(key);
  if (!c) {
    c = curve(svc, stat, RHOS);
    cache.set(key, c);
  }
  return c;
}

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

export function chart(svc: Service, stat: Stat, sel: number): string {
  const loads = loadsFor(svc);
  const measured = loads.flatMap((l) => l.runs.map((r) => statOf(r, stat)));
  const top = Math.max(predict(svc, stat, 0.95), ...measured) * 1.08;
  const ystep = niceStep(top, 5);
  const yTop = Math.ceil(top / ystep) * ystep;
  const x = (rho: number) => M.left + (rho / XMAX) * PW;
  const y = (v: number) => M.top + (1 - v / yTop) * PH;
  const out: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" class="ll-chart" role="img" aria-label="${esc(
      `${stat.label} response time against offered load for ${svc.label} service: measured runs and the M/G/1 prediction`,
    )}">`,
  ];
  if (loads[sel]) {
    const cx = x(loads[sel].rho);
    out.push(`<rect class="ll-sel" x="${(cx - 9).toFixed(1)}" y="${M.top}" width="18" height="${PH}"/>`);
  }
  for (let t = 0; t <= yTop + 1e-9; t += ystep) {
    const yy = y(t).toFixed(1);
    out.push(`<line class="ll-grid" x1="${M.left}" x2="${W - M.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="ll-tick" x="${M.left - 7}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${num(t, Number.isInteger(ystep) ? 0 : 1)}</text>`);
  }
  for (let t = 0; t <= 10; t += 2) {
    out.push(`<text class="ll-tick" x="${x(t / 10).toFixed(1)}" y="${H - M.bottom + 22}" text-anchor="middle">${num(t / 10, 1)}</text>`);
  }
  out.push(`<line class="ll-cap" x1="${x(1)}" x2="${x(1)}" y1="${M.top}" y2="${H - M.bottom}"/>`);
  out.push(`<text class="ll-tick ll-cap-label" x="${x(1) - 9}" y="${H - M.bottom - 7}" text-anchor="end">capacity</text>`);
  out.push(`<text class="ll-axis" x="${M.left + PW / 2}" y="${H - 6}" text-anchor="middle">offered load ρ = λ·E[S]</text>`);
  out.push(`<text class="ll-axis" transform="translate(14 ${M.top + PH / 2}) rotate(-90)" text-anchor="middle">${esc(stat.label)} response time, ms</text>`);
  // model curve, stopped where it leaves the plot
  const vals = modelCurve(svc, stat);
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
  loads.forEach((l) => {
    l.runs.forEach((r, i) => {
      const cx = x(l.rho) + (i - (l.runs.length - 1) / 2) * 4.5;
      out.push(`<circle class="ll-pt" cx="${cx.toFixed(1)}" cy="${y(statOf(r, stat)).toFixed(1)}" r="3.4"/>`);
    });
  });
  out.push(`</svg>`);
  return out.join("");
}

const list = (xs: string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function readout(svc: Service, stat: Stat, sel: number): string {
  const l = loadsFor(svc)[sel];
  if (!l) return "";
  const vals = l.runs.map((r) => statOf(r, stat)).sort((a, b) => a - b);
  const us = l.runs.map((r) => r.u);
  const digits = (v: number) => (v < 10 ? 2 : v < 100 ? 1 : 0);
  const pred = predict(svc, stat, l.rho);
  const ulo = Math.min(...us);
  const uhi = Math.max(...us);
  const u = num(ulo, 3) === num(uhi, 3) ? num(ulo, 3) : `${num(ulo, 3)} to ${num(uhi, 3)}`;
  return (
    `Offered load <strong>${num(l.rho, 2)}</strong>, measured utilization ${u}. ` +
    `${esc(stat.label)}: measured ${list(vals.map((v) => num(v, digits(v))))} ms in ${l.runs.length} runs; ` +
    `M/G/1 predicts ${num(pred, digits(pred))} ms.`
  );
}

export const initialLoad = (svc: Service, load: unknown): number => {
  const loads = loadsFor(svc);
  const want = typeof load === "number" ? load : 0.9;
  let best = 0;
  loads.forEach((l, i) => {
    if (Math.abs(l.rho - want) < Math.abs(loads[best].rho - want)) best = i;
  });
  return best;
};

export function render(props: Props): string {
  const svc = serviceFor(props.dist);
  const stat = statFor(props.stat);
  const sel = initialLoad(svc, props.load);
  const loads = loadsFor(svc);
  const group = (label: string, items: { key: string; label: string }[], attr: string, on: string) =>
    `<div class="ll-choices" role="group" aria-label="${label}">${items
      .map((s) => `<button type="button" name="${attr}-${esc(s.key)}" data-${attr}="${esc(s.key)}" aria-pressed="${s.key === on}" disabled>${esc(s.label)}</button>`)
      .join("")}</div>`;
  const rho = loads[sel]?.rho ?? 0;
  return `<figure class="ll" data-dist="${svc.key}" data-stat="${stat.key}" data-sel="${sel}">
<div class="ll-bar">${group("Service-time distribution", [...SERVICES], "dist", svc.key)}${group("Statistic", [...STATS], "stat", stat.key)}</div>
<div class="ll-legend"><span class="ll-key ll-key-model">M/G/1 prediction</span><span class="ll-key ll-key-pt">measured, one dot per run</span><span class="ll-key ll-key-sel">load in the readout</span></div>
<div data-part="chart">${chart(svc, stat, sel)}</div>
<label class="ll-slider"><span>Offered load <output name="load-out">${num(rho, 2)}</output></span><input type="range" name="load" min="0" max="${Math.max(loads.length - 1, 0)}" step="1" value="${sel}" aria-valuetext="${num(rho, 2)}" disabled></label>
<p class="ll-readout" data-part="readout" aria-live="polite">${readout(svc, stat, sel)}</p>
<figcaption>Each dot is one 12-second (20-second below load 0.45) run with its first 2 seconds dropped, with response time measured from the request's scheduled send time. The line is the M/G/1 first-come first-served prediction for the drawn service-time distribution, computed in the page; it includes no overhead outside the drawn service time, which the measured utilization in the readout does include.</figcaption>
</figure>`;
}

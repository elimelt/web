// The load view of the overload figure, drawn at build time: one small chart
// per admission policy of goodput against offered load, with the Go server's
// measurements (median and range of 3 runs) as points and the simulation of
// the same policy as a line, on shared axes.

import { esc } from "../../shared/format";
import { MEASURED, type MeasuredPoint } from "./measured";
import { DEFAULTS, POLICIES, POLICY_KEYS, simulate, type PolicyKey, type Result } from "./model";

export const RATES: number[] = MEASURED.rates;
export const CURVE_RATES = [200, 500, 800, 1100, 1400, 1600, 1750, 1900, 2100, 2400, 2700, 3000, 3500, 4000];
export const CAPACITY = DEFAULTS.cores / DEFAULTS.meanService;

export const median = (xs: number[]): number => {
  const a = [...xs].sort((x, y) => x - y);
  const n = a.length;
  return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
};

export const measuredAt = (policy: PolicyKey, rate: number): MeasuredPoint | undefined => MEASURED.policies[policy]?.[String(rate)];

export const int = (v: number): string => Math.round(v).toLocaleString("en-US");
/** Rounds half to even, as summarize.py (Python's round) does for the note's tables. */
export const even = (v: number): string => {
  const f = Math.floor(v);
  const d = v - f;
  const n = Math.abs(d - 0.5) < 1e-9 ? (f % 2 === 0 ? f : f + 1) : Math.round(v);
  return n.toLocaleString("en-US");
};
const f1 = (v: number) => v.toFixed(1);

/** Steady-load simulation of one policy at each curve rate, 8 s per point. */
export const curve = (policy: PolicyKey, seed = 1): Result[] => CURVE_RATES.map((rate) => simulate({ ...DEFAULTS, policy, rate, duration: 8 }, seed));

// One panel, viewBox 220 x 160.
const W = 220;
const H = 160;
const M = { left: 36, right: 8, top: 8, bottom: 22 };
const XMAX = 4200;
const YMAX = 2200;
const pw = W - M.left - M.right;
const ph = H - M.top - M.bottom;
const x = (v: number) => M.left + (Math.min(v, XMAX) / XMAX) * pw;
const y = (v: number) => M.top + (1 - Math.min(v, YMAX) / YMAX) * ph;

export function panel(policy: PolicyKey, sim: Result[]): string {
  const parts: string[] = [];
  for (const v of [0, 1000, 2000]) {
    parts.push(`<line class="ovl-grid" x1="${M.left}" x2="${W - M.right}" y1="${f1(y(v))}" y2="${f1(y(v))}"/>`);
    parts.push(`<text class="ovl-tick" x="${M.left - 4}" y="${f1(y(v) + 3.5)}" text-anchor="end">${v ? `${v / 1000}k` : "0"}</text>`);
  }
  for (const v of [0, 2000, 4000]) parts.push(`<text class="ovl-tick" x="${f1(x(v))}" y="${H - 6}" text-anchor="middle">${v ? `${v / 1000}k` : "0"}</text>`);
  parts.push(
    `<path class="ovl-ideal" d="M${f1(x(0))} ${f1(y(0))}L${f1(x(CAPACITY))} ${f1(y(CAPACITY))}L${f1(x(XMAX))} ${f1(y(CAPACITY))}"/>`,
    `<line class="ovl-axis" x1="${M.left}" x2="${W - M.right}" y1="${H - M.bottom}" y2="${H - M.bottom}"/>`,
  );
  parts.push(`<path class="ovl-sim" d="M${sim.map((c) => `${f1(x(c.params.rate))} ${f1(y(c.goodput))}`).join("L")}"/>`);
  for (const r of RATES) {
    const m = measuredAt(policy, r);
    if (!m) continue;
    const lo = Math.min(...m.goodput);
    const hi = Math.max(...m.goodput);
    const mid = median(m.goodput);
    if (y(lo) - y(hi) > 1) parts.push(`<line class="ovl-bar" x1="${f1(x(r))}" x2="${f1(x(r))}" y1="${f1(y(lo))}" y2="${f1(y(hi))}"/>`);
    parts.push(`<circle class="ovl-pt" cx="${f1(x(r))}" cy="${f1(y(mid))}" r="3"><title>${int(r)} offered: ${even(mid)} goodput measured (runs ${even(lo)} to ${even(hi)})</title></circle>`);
  }
  return parts.join("");
}

/** The panel's heading numbers: goodput at the highest measured load, measured and simulated. */
export function headline(policy: PolicyKey, sim: Result[]): string {
  const top = RATES[RATES.length - 1];
  const m = measuredAt(policy, top);
  const s = sim.find((c) => c.params.rate === top);
  return `at ${int(top)} offered: ${m ? even(median(m.goodput)) : "?"} measured, ${s ? int(s.goodput) : "?"} simulated`;
}

export function renderLoad(): string {
  const panels = POLICY_KEYS.map((p) => {
    const sim = curve(p);
    const label = `Goodput against offered load, ${POLICIES[p].label}: ${headline(p, sim)} requests/s.`;
    return `<section class="ovl-panel" data-policy="${p}">
<p class="ovl-head"><b>${esc(POLICIES[p].label)}</b><span>${headline(p, sim)}</span></p>
<svg class="ovl-small" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${panel(p, sim)}</svg>
</section>`;
  }).join("");
  const key = `<div class="ovl-key" aria-hidden="true">
<span><span class="ovl-sw ovl-sw-pt"></span>Go server, median and range of 3 runs</span>
<span><span class="ovl-sw ovl-sw-sim"></span>simulation</span>
<span><span class="ovl-sw ovl-sw-ideal"></span>min(offered, capacity ≈ ${int(CAPACITY)})</span>
<span>x: offered load, y: goodput, both in requests/s</span>
</div>`;
  return `<figure class="ovl ovl-load" data-mdx-static>
<div class="ovl-grid5">${panels}${key}</div>
<figcaption>Goodput is the rate of requests answered within the client's 100 ms deadline. Points are measurements of a Go HTTP/2 server on 2 pinned cores, each request burning an exponentially distributed ~1 ms of CPU, under open-loop Poisson load from a separate process. Lines come from a discrete-event simulation of the same policies on a 2-core processor-sharing server.</figcaption>
</figure>`;
}

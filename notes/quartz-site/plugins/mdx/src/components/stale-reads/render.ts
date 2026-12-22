// Markup for the stale-read figure, a static figure. The build runs the
// Monte Carlo model for every curve with a fixed seed and draws the finished
// charts; no script loads. Two presets:
//   profiles  one small panel per latency profile, each with (3, 1, 1),
//             (3, 1, 2) and (3, 2, 2) and the 99.9th percentile write latency
//             at W = 1 and W = 2;
//   sloppy    (3, 2, 2) on LNKD-DISK with nodes down 1%, 5% and 10% of the
//             time, beside (3, 1, 1) at 5%.

import { esc } from "../../shared/format";
import { HINT_MS, OUTAGE_MS, PROFILE_KEYS, PROFILES, run, TIMES, TRIALS, type Result, type Setting } from "./model";

export interface Props {
  preset?: unknown;
}

/** Chart geometry: viewBox size, margins, the gap for the t = 0 column, and the ticks drawn. */
export interface Geom {
  W: number;
  H: number;
  M: { left: number; right: number; top: number; bottom: number };
  zeroGap: number;
  /** [time ms, label, minor]; minor labels are hidden at phone width. */
  xTicks: [number, string, boolean][];
  /** Decades (exponents) that get a label; every decade gets a grid line. */
  yLabels: number[];
  /** Draw axis titles. */
  titles: boolean;
}

export const Y_FLOOR = 1e-4;

// The wide chart of the sloppy preset. Wide enough for "0.01%" and "100 s" at
// the phone font size (20 units), with room for the axis title.
export const WIDE: Geom = {
  W: 640,
  H: 250,
  M: { left: 66, right: 22, top: 12, bottom: 46 },
  zeroGap: 52,
  xTicks: [
    [0, "0", false],
    [0.1, "0.1 ms", true],
    [1, "1 ms", false],
    [10, "10 ms", true],
    [100, "0.1 s", false],
    [1000, "1 s", true],
    [10000, "10 s", false],
    [100000, "100 s", true],
  ],
  yLabels: [0, -1, -2, -3, -4],
  titles: true,
};

// One small panel of the profiles preset: two to a row on the page, one on a
// phone, so it is drawn at close to its viewBox size at both widths.
export const PANEL: Geom = {
  W: 300,
  H: 170,
  M: { left: 44, right: 12, top: 8, bottom: 24 },
  zeroGap: 22,
  xTicks: [
    [0, "0", false],
    [1, "1 ms", false],
    [100, "0.1 s", false],
    [10000, "10 s", false],
  ],
  yLabels: [0, -2, -4],
  titles: false,
};

const lmin = Math.log10(TIMES[1]);
const lmax = Math.log10(TIMES[TIMES.length - 1]);

export function xOf(g: Geom, t: number): number {
  const x0 = g.M.left + g.zeroGap;
  return t <= 0 ? g.M.left + 8 : x0 + ((Math.log10(t) - lmin) / (lmax - lmin)) * (g.W - g.M.right - x0);
}

export function yOf(g: Geom, p: number): number {
  const v = Math.log10(Math.max(p, Y_FLOOR));
  return g.M.top + (-v / -Math.log10(Y_FLOOR)) * (g.H - g.M.top - g.M.bottom);
}

export function fmtP(p: number): string {
  if (p === 0) return "0";
  if (p >= 0.1) return `${(p * 100).toFixed(0)}%`;
  if (p >= 0.01) return `${(p * 100).toFixed(1)}%`;
  if (p >= 0.001) return `${(p * 100).toFixed(2)}%`;
  return `${(p * 100).toFixed(3)}%`;
}

const fmtMs = (v: number): string => (v >= 100 ? `${v.toFixed(0)} ms` : v >= 10 ? `${v.toFixed(1)} ms` : `${v.toFixed(2)} ms`);
const DECADE = ["100%", "10%", "1%", "0.1%", "0.01%"];

const prob = (res: Result, k: number): number => (res.ok[k] ? res.stale[k] / res.ok[k] : NaN);

/** One curve to draw: the setting it ran, its legend text and its series class. */
export interface Curve {
  st: Setting;
  text: string;
  cls: string;
}

function path(g: Geom, res: Result): string {
  const pts = res.times.map((t, k) => `${xOf(g, t).toFixed(1)},${yOf(g, prob(res, k)).toFixed(1)}`);
  // A break between the t = 0 point and the log axis.
  return `<path class="sr-zero" d="M${pts[0]}L${pts[1]}"/><polyline points="${pts.slice(1).join(" ")}"/>`;
}

export function chart(g: Geom, series: { cls: string; res: Result }[], aria: string): string {
  const { W, H, M } = g;
  const out: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="sr-chart" role="img" aria-label="${esc(aria)}">`];
  for (let e = 0; e >= Math.log10(Y_FLOOR); e--) {
    const yy = yOf(g, 10 ** e).toFixed(1);
    out.push(`<line class="sr-grid" x1="${M.left}" x2="${W - M.right}" y1="${yy}" y2="${yy}"/>`);
    if (g.yLabels.includes(e)) out.push(`<text class="sr-tick" x="${M.left - 6}" y="${(+yy + 4).toFixed(1)}" text-anchor="end">${DECADE[-e]}</text>`);
  }
  for (const [t, text, minor] of g.xTicks) {
    const xx = xOf(g, t).toFixed(1);
    out.push(`<line class="sr-grid sr-vgrid" x1="${xx}" x2="${xx}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    out.push(`<text class="sr-tick sr-xtick${minor ? " sr-minor" : ""}" x="${xx}" y="${H - M.bottom + 16}" text-anchor="middle">${esc(text.replace(" ", "\u202f"))}</text>`);
  }
  if (g.titles) {
    const ym = (M.top + H - M.bottom) / 2;
    out.push(`<text class="sr-axis sr-ylab" x="13" y="${ym}" text-anchor="middle" transform="rotate(-90 13 ${ym})">P(read is stale)</text>`);
    out.push(`<text class="sr-axis" x="${(M.left + g.zeroGap + W - M.right) / 2}" y="${H - 5}" text-anchor="middle">time from commit to read</text>`);
  }
  for (const s of series) out.push(`<g class="sr-series ${s.cls}">${path(g, s.res)}</g>`);
  out.push(`</svg>`);
  return out.join("");
}

function legend(curves: Curve[]): string {
  return `<ul class="sr-legend">${curves.map((c) => `<li><span class="sr-swatch ${c.cls}"></span>${esc(c.text)}</li>`).join("")}</ul>`;
}

// ---- profiles: one panel per latency profile ------------------------------------------

export const QUORUMS: { N: number; R: number; W: number; cls: string }[] = [
  { N: 3, R: 2, W: 2, cls: "sr-c3" },
  { N: 3, R: 1, W: 2, cls: "sr-c2" },
  { N: 3, R: 1, W: 1, cls: "sr-c1" },
];

export function profilePanel(key: string): string {
  const prof = PROFILES[key];
  const runs = QUORUMS.map((q) => ({ cls: q.cls, res: run({ profile: key, N: q.N, R: q.R, W: q.W, f: 0 }) }));
  const w1 = runs[2].res.writeP999;
  const w2 = runs[1].res.writeP999;
  const aria = `${prof.label}: probability that a read is stale against time since commit for (3, 1, 1), (3, 1, 2) and (3, 2, 2), log scales`;
  return [
    `<div class="sr-panel" data-profile="${esc(key)}">`,
    `<p class="sr-ptitle">${esc(prof.label)} <span>(${esc(key)})</span></p>`,
    chart(PANEL, runs, aria),
    `<p class="sr-lat">99.9th pct. write latency: ${fmtMs(w1)} at W = 1, ${fmtMs(w2)} at W = 2</p>`,
    `</div>`,
  ].join("");
}

function profiles(): string {
  const curves: Curve[] = QUORUMS.slice()
    .reverse()
    .map((q) => ({ st: { profile: "", ...q, f: 0 }, cls: q.cls, text: `(${q.N}, ${q.R}, ${q.W})${q.R + q.W > q.N ? ", R + W > N" : ""}` }));
  return [
    `<figure class="sr" data-preset="profiles">`,
    legend(curves),
    `<div class="sr-panels">${PROFILE_KEYS.map(profilePanel).join("")}</div>`,
    `<figcaption>Simulation, not measurement: ${TRIALS.toLocaleString("en-US")} trials per curve, each a write and then a read t after it commits (x axis, 0 to 100 s, log scale), with message delays drawn from the distributions Bailis et al. (2012) fitted to production latencies at LinkedIn and Yammer; the three-datacenter setting adds 75 ms between datacenters. Y axis: the fraction of reads that are stale, log scale; values at or below 0.01%, including every (3, 2, 2) read, are drawn on the bottom line. Nothing fails. The latencies are the simulated 99.9th percentiles of commit time. The model is checked against the Python simulator beside the note and against closed forms.</figcaption>`,
    `</figure>`,
  ].join("");
}

// ---- sloppy: (3, 2, 2) under node failures ---------------------------------------------

export const SLOPPY: Curve[] = [
  { st: { profile: "LNKD-DISK", N: 3, R: 2, W: 2, f: 0.01 }, cls: "sr-f1", text: "(3, 2, 2), each node down 1% of the time" },
  { st: { profile: "LNKD-DISK", N: 3, R: 2, W: 2, f: 0.05 }, cls: "sr-f5", text: "(3, 2, 2), down 5%" },
  { st: { profile: "LNKD-DISK", N: 3, R: 2, W: 2, f: 0.1 }, cls: "sr-f10", text: "(3, 2, 2), down 10%" },
  { st: { profile: "LNKD-DISK", N: 3, R: 1, W: 1, f: 0.05 }, cls: "sr-c1 sr-dash", text: "(3, 1, 1), down 5%" },
];

function sloppy(): string {
  const runs = SLOPPY.map((c) => ({ cls: c.cls, res: run(c.st) }));
  return [
    `<figure class="sr" data-preset="sloppy">`,
    chart(WIDE, runs, "LNKD-DISK with node failures: probability that a read is stale against time since commit, for (3, 2, 2) with nodes down 1%, 5% and 10% of the time and (3, 1, 1) at 5%, log scales"),
    legend(SLOPPY),
    `<figcaption>Simulation, not measurement: ${TRIALS.toLocaleString("en-US")} trials per curve on the LNKD-DISK latencies, each a write and then a read. Reads and writes go to the first N reachable nodes of the key's preference list. A failed node stays down ${OUTAGE_MS / 1000} s on average, and its substitute hands the version back about ${HINT_MS / 1000} s after it recovers (assumed values). Values at or below 0.01% are drawn on the bottom line. The model is checked against the Python simulator beside the note and against closed forms.</figcaption>`,
    `</figure>`,
  ].join("");
}

export const PRESETS = ["profiles", "sloppy"] as const;
export const presetKey = (v: unknown): (typeof PRESETS)[number] => (v === "sloppy" ? "sloppy" : "profiles");

export function render(props: Props = {}): string {
  return presetKey(props.preset) === "sloppy" ? sloppy() : profiles();
}

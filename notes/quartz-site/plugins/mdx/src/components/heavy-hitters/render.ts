// Markup for the heavy-hitter figure: the true top 20 pages at one point of
// the recorded substream with each summary's estimate and interval, and below
// it one page's history through the day, whose time axis sets that point. The
// build renders the default view (Space-Saving with 64 counters at the end of
// the day, and the history of the fifth most viewed page), which
// figure_ref.py computed; the client loads the substream and recomputes every
// view from the model.

import { esc, num } from "../../shared/format";
import initialJson from "../../../../../../content/algorithms/probabilistic/heavy-hitter-experiments/initial.json";
import metaJson from "../../../../../../content/algorithms/probabilistic/heavy-hitter-experiments/meta.json";
import { ALGS, BUDGETS, HISTORY_STEP, TOP, type Alg, type Change, type History } from "./model";

export interface Meta {
  records: number;
  keys: number;
  views: number;
  hourStart: number[];
  top: string[];
}
export const META = metaJson as Meta;

/** What the chart and the readout need, whether computed now or at build time. */
export interface View {
  alg: Alg;
  budget: number;
  t: number;
  n: number;
  top: number[];
  truth: number[];
  est: number[];
  lo: number[];
  hi: number[];
  reported: boolean[];
  hits: number;
  maxErr: number;
  bound: number;
}

interface Initial {
  history: History;
  top: number[];
  truth: number[];
  est: number[];
  lo: number[];
  hi: number[];
  reported: number[];
  hits: number;
  maxErr: number;
  bound: number;
  n: number;
}

export const DEFAULT_ALG: Alg = "ss";
export const DEFAULT_BUDGET = 64;
/** The page whose history is drawn first: the fifth most viewed of the day. */
export const DEFAULT_KEY = 4;

export function initialHistory(): History {
  return (initialJson as Initial).history;
}

export function initialView(): View {
  const i = initialJson as Initial;
  const rep = new Set(i.reported);
  return {
    alg: DEFAULT_ALG,
    budget: DEFAULT_BUDGET,
    t: META.records,
    n: i.n,
    top: i.top,
    truth: i.truth,
    est: i.est,
    lo: i.lo,
    hi: i.hi,
    reported: i.top.map((k) => rep.has(k)),
    hits: i.hits,
    maxErr: i.maxErr,
    bound: i.bound,
  };
}

const fmt = (v: number) => Math.round(v).toLocaleString("en-US");

/** A page's label: its title for the 20 most viewed keys of the day, its rank otherwise. */
export function keyLabel(key: number): string {
  const name = META.top[key];
  if (name === undefined) return `page ranked ${fmt(key + 1)}`;
  const sp = name.indexOf(" ");
  const project = name.slice(0, sp);
  const title = name.slice(sp + 1).replace(/_/g, " ");
  return `${title} (${project})`;
}

function clip(s: string, n: number): string {
  const chars = Array.from(s);
  return chars.length <= n ? s : chars.slice(0, n - 1).join("") + "…";
}

/** Hour of the day (0 to 24) that a record position falls in. */
export function hourOf(t: number): number {
  let h = 0;
  while (h < 24 && META.hourStart[h + 1] <= t - 1) h++;
  return t === 0 ? 0 : h;
}

export function positionText(t: number): string {
  if (t === 0) return "no records yet";
  if (t >= META.records) return `all ${fmt(META.records)} records`;
  return `${fmt(t)} records, hour ${hourOf(t)}`;
}

export function chart(v: View, narrow = false, selected = -1): string {
  const W = narrow ? 360 : 600;
  const labelW = narrow ? 128 : 210;
  const L = { left: labelW + 14, right: 12, top: 24, bottom: 34 };
  const rowH = 19;
  const H = L.top + TOP * rowH + L.bottom;
  const pw = W - L.left - L.right;
  let lo = Infinity;
  let hi = 1;
  for (let i = 0; i < v.top.length; i++) {
    lo = Math.min(lo, Math.max(1, v.truth[i]), Math.max(1, v.lo[i]), Math.max(1, v.est[i]));
    hi = Math.max(hi, v.truth[i], v.hi[i], v.est[i]);
  }
  if (!isFinite(lo)) lo = 1;
  const e0 = Math.floor(Math.log10(lo));
  const e1 = Math.max(e0 + 1, Math.ceil(Math.log10(hi * 1.02)));
  const x = (val: number) => L.left + ((Math.log10(Math.max(val, 10 ** e0)) - e0) / (e1 - e0)) * pw;
  const parts: string[] = [];
  for (let e = e0; e <= e1; e++) {
    for (const m of [1, 2, 5]) {
      const val = m * 10 ** e;
      if (val > 10 ** e1 || (m > 1 && e === e1)) continue;
      const xx = x(val).toFixed(1);
      parts.push(`<line class="hh-grid${m === 1 ? "" : " hh-grid-minor"}" x1="${xx}" x2="${xx}" y1="${L.top - 4}" y2="${L.top + TOP * rowH}"/>`);
      if (m === 1 || (!narrow && e1 - e0 <= 3))
        parts.push(`<text class="hh-tick" x="${xx}" y="${L.top + TOP * rowH + 14}" text-anchor="middle">${val < 1000 ? val : narrow ? (val >= 1e6 ? `${val / 1e6}M` : `${val / 1000}k`) : fmt(val)}</text>`);
    }
  }
  parts.push(`<text class="hh-axis" x="${L.left + pw / 2}" y="${H - 4}" text-anchor="middle">views (log scale)</text>`);
  parts.push(`<text class="hh-head" x="${labelW}" y="${L.top - 9}" text-anchor="end">true top ${TOP} so far</text>`);
  for (let i = 0; i < v.top.length; i++) {
    const y = L.top + i * rowH + rowH / 2;
    const label = clip(keyLabel(v.top[i]), narrow ? 17 : 30);
    const sel = v.top[i] === selected;
    const name = `${keyLabel(v.top[i])}: ${fmt(v.truth[i])} views, estimate ${fmt(v.est[i])}${v.reported[i] ? ", reported" : ""}. Show its history.`;
    parts.push(`<g class="hh-rowg${sel ? " hh-sel" : ""}" data-key="${v.top[i]}" role="button" tabindex="-1" aria-pressed="${sel}" aria-label="${esc(name)}">`);
    parts.push(`<rect class="hh-rowbg" x="0" y="${(y - rowH / 2).toFixed(1)}" width="${W}" height="${rowH}" rx="3"/>`);
    parts.push(`<text class="hh-label${v.reported[i] ? " hh-rep" : ""}" x="${labelW}" y="${(y + 4).toFixed(1)}" text-anchor="end">${esc(label)}</text>`);
    parts.push(`<rect class="${v.reported[i] ? "hh-mark-on" : "hh-mark-off"}" x="${labelW + 4}" y="${(y - 4).toFixed(1)}" width="7" height="7"/>`);
    const a = Math.max(v.lo[i], 10 ** e0);
    const b = Math.max(v.hi[i], 10 ** e0);
    if (b > a) parts.push(`<line class="hh-int" x1="${x(a).toFixed(1)}" x2="${x(b).toFixed(1)}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}"/>`);
    parts.push(`<circle class="hh-true" cx="${x(v.truth[i]).toFixed(1)}" cy="${y.toFixed(1)}" r="4"/>`);
    const ex = v.est[i] < 10 ** e0 ? L.left - 2 : x(v.est[i]);
    parts.push(`<path class="hh-est" d="M${ex.toFixed(1)},${(y - 5).toFixed(1)}l5,5l-5,5l-5,-5z"/>`);
    parts.push(`</g>`);
  }
  const algName = ALGS.find((a) => a.id === v.alg)!.label;
  const aria = `For the ${TOP} pages with the most views in the first ${fmt(v.t)} records, the true view count, the estimate from ${algName} with ${v.budget} counters' worth of memory, and the interval the summary guarantees, on a log scale.`;
  return `<svg class="hh-chart" viewBox="0 0 ${W} ${H}" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

/** Geometry of the history chart, shared with the client's pointer handling. */
export function timelineBox(narrow: boolean) {
  const W = narrow ? 360 : 600;
  const L = { left: narrow ? 44 : 52, right: 12, top: 24, bottom: 34 };
  const H = 200;
  return { W, H, L, pw: W - L.left - L.right, ph: H - L.top - L.bottom };
}

/** Records processed at a horizontal position of the history chart. */
export function timelineAt(x: number, narrow: boolean): number {
  const { L, pw } = timelineBox(narrow);
  return Math.round(Math.max(0, Math.min(1, (x - L.left) / pw)) * META.records);
}

const niceMax = (v: number) => {
  const e = 10 ** Math.floor(Math.log10(Math.max(v, 1)));
  return ([1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((m) => m * e >= v) ?? 10) * e;
};

/** One page through the day: true views, estimate, guaranteed interval, every change in its counter, and the cursor at t. */
export function timeline(h: History, t: number, narrow = false): string {
  const { W, H, L, pw, ph } = timelineBox(narrow);
  const T = META.records;
  let top = 1;
  for (let i = 0; i < h.t.length; i++) top = Math.max(top, h.truth[i], h.est[i], h.hi[i]);
  const ym = niceMax(top);
  const x = (r: number) => L.left + (r / T) * pw;
  const y = (v: number) => L.top + (1 - Math.max(0, Math.min(v, ym)) / ym) * ph;
  const parts: string[] = [];
  parts.push(`<text class="hh-head hh-tl-title" x="${L.left}" y="13">${esc(clip(keyLabel(h.key), narrow ? 34 : 70))}</text>`);
  for (let k = 0; k <= 4; k++) {
    const v = (ym * k) / 4;
    parts.push(`<line class="hh-grid" x1="${L.left}" x2="${W - L.right}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/>`);
    parts.push(`<text class="hh-tick" x="${L.left - 5}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v >= 10000 ? `${num(v / 1000, 0)}k` : fmt(v)}</text>`);
  }
  for (let hr = 0; hr <= 24; hr += 6) {
    const xx = x(META.hourStart[hr]).toFixed(1);
    parts.push(`<line class="hh-grid" x1="${xx}" x2="${xx}" y1="${L.top}" y2="${L.top + ph}"/>`);
    parts.push(`<text class="hh-tick" x="${xx}" y="${L.top + ph + 14}" text-anchor="middle">${String(hr).padStart(2, "0")}:00</text>`);
  }
  parts.push(`<text class="hh-axis" x="${L.left + pw / 2}" y="${H - 4}" text-anchor="middle">records, by hour of the day (UTC)</text>`);
  const line = (vals: number[]) => vals.map((v, i) => `${i ? "L" : "M"}${x(h.t[i]).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const back = h.lo.map((_, i) => h.lo.length - 1 - i).map((i) => `L${x(h.t[i]).toFixed(1)} ${y(h.lo[i]).toFixed(1)}`).join("");
  parts.push(`<path class="hh-tband" d="${line(h.hi)}${back}Z"/>`);
  parts.push(`<path class="hh-tline-true" d="${line(h.truth)}"/>`);
  parts.push(`<path class="hh-tline-est" d="${line(h.est)}"/>`);
  const base = L.top + ph;
  for (const c of h.changes) {
    const cx = x(c.t + 1).toFixed(1);
    if (c.kind === "enter" || c.kind === "takeover") parts.push(`<path class="hh-ch-in" d="M${cx},${base - 9}l4,7h-8z"/>`);
    else if (c.kind === "discard") parts.push(`<path class="hh-ch-off" d="M${cx},${base - 6}m-3,-3l6,6m0,-6l-6,6"/>`);
    else parts.push(`<path class="hh-ch-out" d="M${cx},${base - 2}l4,-7h-8z"/>`);
  }
  const cx = x(t).toFixed(1);
  parts.push(`<line class="hh-cursor" x1="${cx}" x2="${cx}" y1="${L.top - 4}" y2="${base}"/><circle class="hh-cursor-knob" cx="${cx}" cy="${L.top - 4}" r="4.5"/>`);
  const aria = `History of ${keyLabel(h.key)} through the day: true views, the estimate and its guaranteed interval, with ${h.changes.length} changes in its counter.`;
  return `<svg class="hh-chart" viewBox="0 0 ${W} ${H}" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

/** The selected page's values at the cursor. */
export function stateText(key: number, t: number, truth: number, est: number, lo: number, hi: number): string {
  if (t === 0) return `${esc(keyLabel(key))}: no records yet.`;
  return `At ${positionText(t)}, <strong>${esc(keyLabel(key))}</strong> has ${fmt(truth)} views; the summary estimates ${fmt(est)} and guarantees ${fmt(lo)} to ${fmt(hi)}.`;
}

/** The latest change in the selected page's counter at or before the cursor. */
export function changeText(alg: Alg, h: History, t: number): string {
  let c: Change | null = null;
  for (const ch of h.changes) if (ch.t < t) c = ch;
  const n = h.changes.filter((ch) => ch.t < t).length;
  const head = `${n} change${n === 1 ? "" : "s"} in its ${alg === "mg" || alg === "ss" ? "counter" : "candidate place"} so far${c ? ". The latest" : "."}`;
  if (!c) return head;
  const at = `record ${fmt(c.t + 1)} (hour ${hourOf(c.t + 1)})`;
  const other = c.other >= 0 ? esc(keyLabel(c.other)) : "";
  const place = alg === "mg" || alg === "ss" ? "counter" : "candidate place";
  let what: string;
  switch (c.kind) {
    case "enter":
      what = c.amount > 0 ? `a decrement of every counter by ${fmt(c.amount)} left it a counter with the rest of its record` : `it took a free ${place}`;
      break;
    case "takeover":
      what =
        alg === "ss"
          ? `it took over the smallest counter, ${other}'s, starting from that counter's ${fmt(c.amount)} views, which become its error bound`
          : `its estimate exceeded the smallest candidate's, ${other}'s ${fmt(c.amount)}, and it took that place`;
      break;
    case "lose":
      what = `${other} took over its ${place}, which held ${fmt(c.amount)}`;
      break;
    case "drop":
      what = `a decrement caused by ${other} emptied its counter, which held ${fmt(c.amount)}`;
      break;
    default:
      what = `a decrement absorbed its whole record of ${fmt(c.amount)} view${c.amount === 1 ? "" : "s"}`;
  }
  return `${head}, at ${at}: ${what}.`;
}

export function readout(v: View): string {
  const name = ALGS.find((a) => a.id === v.alg)!.label;
  const head = `After ${positionText(v.t)} (${fmt(v.n)} views), ${name} with memory for ${v.budget} counters reports <strong>${v.hits} of the ${Math.min(TOP, v.top.length)}</strong> most viewed pages among its ${TOP} largest ${v.alg === "mg" || v.alg === "ss" ? "counters" : "candidates"}.`;
  if (v.t === 0) return "No records processed yet.";
  const err = `The largest error on those pages is ${fmt(v.maxErr)} views (${num((100 * v.maxErr) / Math.max(1, v.n), 2)}% of the views so far).`;
  const bound =
    v.alg === "mg"
      ? `Misra–Gries guarantees an underestimate by at most (n − counted)/(k + 1) = ${fmt(v.bound)} views.`
      : v.alg === "ss"
        ? `Space-Saving guarantees an overestimate by at most its smallest counter, ${fmt(v.bound)} views.`
        : v.alg === "cms"
          ? `Count-Min overestimates by at most e·n/w = ${fmt(v.bound)} views for each key with probability at least 1 − e<sup>−4</sup> (98%).`
          : `Count Sketch errs by at most √(3/w)·‖a‖<sub>2</sub> = ${fmt(v.bound)} views for each key with probability at least 0.79.`;
  return `${head} ${err} ${bound}`;
}

export interface Props {
  base?: string;
}

export function render(props: Props): string {
  const base = typeof props.base === "string" ? props.base : "";
  const v = initialView();
  const h = initialHistory();
  const last = h.t.length - 1;
  const algs = ALGS.map((a) => `<option value="${a.id}"${a.id === DEFAULT_ALG ? " selected" : ""}>${esc(a.label)}</option>`).join("");
  const budgets = BUDGETS.map((b) => `<option value="${b}"${b === DEFAULT_BUDGET ? " selected" : ""}>${b} counters, ${fmt(b * 16)} bytes</option>`).join("");
  return [
    `<figure class="hh" data-base="${esc(base)}" data-key="${h.key}">`,
    `<p class="hh-setup"><select name="alg" aria-label="Summary" disabled>${algs}</select> with memory for <select name="budget" aria-label="Memory, in counters" disabled>${budgets}</select>, records <select name="order" aria-label="Record order" disabled><option value="file" selected>as recorded</option><option value="shuffled">shuffled</option></select></p>`,
    `<div class="hh-legend" aria-hidden="true"><span class="hh-key hh-key-true">true views</span><span class="hh-key hh-key-est">estimate</span><span class="hh-key hh-key-int">guaranteed interval</span><span class="hh-key hh-key-rep">reported in the top ${TOP}</span></div>`,
    `<div class="hh-plot" data-part="chart">${chart(v, false, h.key)}</div>`,
    `<p class="hh-readout" data-part="readout" aria-live="polite">${readout(v)}</p>`,
    `<div class="hh-timeline" data-part="timeline" role="slider" tabindex="-1" aria-label="Position in the stream" aria-valuemin="0" aria-valuemax="${META.records}" aria-valuenow="${META.records}" aria-valuetext="${esc(positionText(META.records))}">${timeline(h, META.records)}</div>`,
    `<div class="hh-legend hh-legend-tl" aria-hidden="true"><span class="hh-key hh-key-ttrue">true views</span><span class="hh-key hh-key-test">estimate</span><span class="hh-key hh-key-tint">guaranteed interval</span><span class="hh-key hh-key-in">takes a counter or candidate place</span><span class="hh-key hh-key-out">loses it</span></div>`,
    `<p class="hh-readout hh-event" data-part="event" aria-live="polite">${stateText(h.key, META.records, h.truth[last], h.est[last], h.lo[last], h.hi[last])} ${changeText(DEFAULT_ALG, h, META.records)}</p>`,
    `<figcaption>Pick a page in the top ${TOP} to draw its history below; drag along the history to move through the day. The summaries run in the browser on a recorded substream of the benchmark: the ${fmt(META.records)} records, in file order, whose key hash falls in a fixed 1/4,096 of the hash range (${fmt(META.keys)} pages, ${fmt(META.views)} views over the 24 hours). Memory is counted in 16-byte counters; Count Sketch and Count-Min spend three quarters of it on 4-byte cells (5 and 4 rows) and a quarter on 16-byte candidate entries. Space-Saving and Misra–Gries intervals are deterministic; the sketch intervals hold for each key with the stated probability over the hash functions. "As recorded" is hour by hour; within an hour the records are grouped by project and listed largely in title order. The history is sampled every ${HISTORY_STEP} records; its marks are exact.</figcaption>`,
    `</figure>`,
  ].join("");
}

// Markup for the Windows page-list simulation. The build runs the simulation
// for the preset's starting settings and draws the result; the client redraws
// the same chart and readout when a control changes.

import { esc } from "../../shared/format";
import { TRACES } from "./data";
import { afterLunch, sideBySide, simulate, unpack, type Pass, type ProcSpec, type Result, type Trace } from "./model";

export interface Props {
  preset?: unknown;
}

export type Preset = "side" | "lunch";
export const presetFor = (v: unknown): Preset => (v === "lunch" ? "lunch" : "side");

const cache = new Map<string, Trace>();
export function trace(name: string): Trace {
  let t = cache.get(name);
  if (!t) {
    t = unpack(TRACES[name]);
    cache.set(name, t);
  }
  return t;
}

export const nf = (v: number): string => v.toLocaleString("en-US");
export const mib = (frames: number): string => {
  const m = (frames * 4) / 1024;
  return `${Number.isInteger(m) ? m : m.toFixed(1)} MiB`;
};

// --- Side-by-side preset: gcc and bzip2 share memory. ---------------------

export const SIDE = {
  a: "cc1",
  b: "bzip2",
  names: ["gcc", "bzip2"],
  frames: { min: 1024, max: 4096, step: 256, start: 2048 },
  /** Hard working set maxima offered, in pages; 0 = no hard maximum. */
  caps: [0, 1024, 768, 512, 384, 256],
  capStart: 0,
};

export const capLabel = (cap: number): string => (cap === 0 ? "none" : `${nf(cap)} pages`);
/** The slider's spoken value: the maximum, not its position (the positions run from no maximum to the tightest). */
export const capText = (cap: number): string => (cap === 0 ? "no hard maximum" : `hard maximum ${nf(cap)} pages per program`);

export function runSide(frames: number, cap: number): Result {
  const a = trace(SIDE.a);
  const b = trace(SIDE.b);
  const wsMax = cap === 0 ? Infinity : cap;
  const procs: ProcSpec[] = [
    { trace: a, priority: 5, wsMax },
    { trace: b, priority: 5, wsMax },
  ];
  return simulate(procs, sideBySide(a, b), { frames, priorityLists: true, superfetch: false });
}

// --- After-lunch preset: gcc, then an xz job, then gcc again. -------------

export const LUNCH = {
  user: "cc1",
  job: "xz",
  names: ["gcc", "xz"],
  frames: 4096,
  gap: 4,
  configs: [
    { key: "fifo", label: "One standby list", short: "one FIFO standby list and every page at priority 5 (before Vista)", priorityLists: false, jobPriority: 5, superfetch: false },
    { key: "prio1", label: "Job at priority 1", short: "eight standby lists and the job's pages at priority 1", priorityLists: true, jobPriority: 1, superfetch: false },
    { key: "fetch", label: "SuperFetch", short: "eight standby lists, every page at priority 5, and SuperFetch prefetch after the job exits", priorityLists: true, jobPriority: 5, superfetch: true },
  ],
} as const;

export type LunchKey = (typeof LUNCH.configs)[number]["key"];
export const lunchConfig = (k: unknown) => LUNCH.configs.find((c) => c.key === k) ?? LUNCH.configs[0];

export function lunchPasses(): Pass[] {
  return afterLunch(trace(LUNCH.user), trace(LUNCH.job), LUNCH.gap);
}

export function runLunch(key: unknown): Result {
  const c = lunchConfig(key);
  const procs: ProcSpec[] = [
    { trace: trace(LUNCH.user), priority: 5, wsMax: Infinity },
    { trace: trace(LUNCH.job), priority: c.jobPriority, wsMax: Infinity },
  ];
  return simulate(procs, lunchPasses(), { frames: LUNCH.frames, priorityLists: c.priorityLists, superfetch: c.superfetch });
}

// --- Chart -----------------------------------------------------------------

const W = 640;
const AREA_TOP = 22;
const AREA_H = 170;
const GAP = 34;
const STRIP_H = 80;
const H = AREA_TOP + AREA_H + GAP + STRIP_H + 30;
const L = 54;
const R = 10;
const PW = W - L - R;
/**
 * The fault strip's fixed top (faults per pass) for both presets, on a log
 * scale so that a pass with a few faults still shows: the largest count any
 * setting reaches is 972 (side by side) and 460 (after lunch).
 */
export const STRIP_MAX = { side: 1000, lunch: 1000 } as const;
/** Height of a count on the strip's log scale: log10(1 + v), 0 at the axis. */
export const stripHeight = (v: number, max: number): number => (Math.log10(1 + Math.min(v, max)) / Math.log10(1 + max)) * STRIP_H;
const STRIP_TICKS = [0, 10, 100, 1000];

interface Band {
  cls: string;
  values: number[];
}

function bands(res: Result, owners: number): Band[] {
  const out: Band[] = [];
  for (let p = 0; p < owners; p++) {
    out.push({ cls: `winmm-ws${p}`, values: res.snaps.map((s) => s.ws[p]) });
    out.push({ cls: `winmm-sb${p}`, values: res.snaps.map((s) => s.standby[p] + s.modified[p]) });
  }
  out.push({ cls: "winmm-zero", values: res.snaps.map((s) => s.avail0) });
  return out;
}

function areaPaths(bs: Band[], frames: number): string {
  const n = bs[0].values.length;
  const x = (i: number) => L + (i / n) * PW;
  const y = (v: number) => AREA_TOP + AREA_H * (1 - v / frames);
  const base = new Array<number>(n).fill(0);
  const out: string[] = [];
  for (const b of bs) {
    const top = base.map((v, i) => v + b.values[i]);
    // Step shape: each pass is a column of width PW / n.
    const up: string[] = [];
    for (let i = 0; i < n; i++) up.push(`${x(i).toFixed(1)} ${y(top[i]).toFixed(1)}`, `${x(i + 1).toFixed(1)} ${y(top[i]).toFixed(1)}`);
    const down: string[] = [];
    for (let i = n - 1; i >= 0; i--) down.push(`${x(i + 1).toFixed(1)} ${y(base[i]).toFixed(1)}`, `${x(i).toFixed(1)} ${y(base[i]).toFixed(1)}`);
    out.push(`<path class="${b.cls}" d="M${up.join("L")}L${down.join("L")}Z"/>`);
    for (let i = 0; i < n; i++) base[i] = top[i];
  }
  return out.join("");
}

function strip(res: Result, procs: number[], max: number): string {
  const n = res.snaps.length;
  const bw = PW / n;
  const y0 = AREA_TOP + AREA_H + GAP + STRIP_H;
  const out: string[] = [];
  res.snaps.forEach((s, i) => {
    const hard = procs.reduce((t, p) => t + s.hard[p], 0);
    const soft = procs.reduce((t, p) => t + s.soft[p], 0);
    const x = (L + i * bw).toFixed(2);
    const w = Math.max(bw - 0.3, 0.6).toFixed(2);
    // stacked on the log scale: the hard bar ends at log(hard), the soft bar at log(hard + soft)
    const hh = stripHeight(hard, max);
    const hs = stripHeight(hard + soft, max) - hh;
    if (hh > 0) out.push(`<rect class="winmm-hard" x="${x}" y="${(y0 - hh).toFixed(1)}" width="${w}" height="${hh.toFixed(1)}"/>`);
    if (hs > 0) out.push(`<rect class="winmm-soft" x="${x}" y="${(y0 - hh - hs).toFixed(1)}" width="${w}" height="${hs.toFixed(1)}"/>`);
  });
  return out.join("");
}

export interface PhaseMark {
  start: number;
  end: number;
  label: string;
}

export function chart(res: Result, frames: number, owners: number, faultProcs: number[], phases: PhaseMark[], stripMax: number, label: string): string {
  const n = res.snaps.length;
  const x = (i: number) => L + (i / n) * PW;
  const out: string[] = [`<svg viewBox="0 0 ${W} ${H}" class="winmm-chart" role="img" aria-label="${esc(label)}">`];
  out.push(areaPaths(bands(res, owners), frames));
  const yb = AREA_TOP + AREA_H;
  out.push(`<line class="winmm-axis-line" x1="${L}" x2="${W - R}" y1="${yb}" y2="${yb}"/>`);
  out.push(`<text class="winmm-tick" x="${L - 6}" y="${AREA_TOP + 4}" text-anchor="end">${(frames * 4) / 1024}</text>`);
  out.push(`<text class="winmm-axis" transform="translate(14 ${AREA_TOP + AREA_H / 2}) rotate(-90)" text-anchor="middle">memory, MiB</text>`);
  out.push(`<text class="winmm-tick" x="${L - 6}" y="${yb}" text-anchor="end">0</text>`);
  for (const ph of phases) {
    const x0 = x(ph.start);
    const x1 = x(ph.end);
    if (ph.start > 0) out.push(`<line class="winmm-phase" x1="${x0.toFixed(1)}" x2="${x0.toFixed(1)}" y1="${AREA_TOP - 18}" y2="${AREA_TOP + AREA_H + GAP + STRIP_H}"/>`);
    if (ph.label) out.push(`<text class="winmm-phase-label" x="${((x0 + x1) / 2).toFixed(1)}" y="${AREA_TOP - 7}" text-anchor="middle">${esc(ph.label)}</text>`);
  }
  const ys = AREA_TOP + AREA_H + GAP;
  out.push(`<line class="winmm-axis-line" x1="${L}" x2="${W - R}" y1="${ys + STRIP_H}" y2="${ys + STRIP_H}"/>`);
  out.push(strip(res, faultProcs, stripMax));
  for (const t of STRIP_TICKS.filter((v) => v <= stripMax)) {
    const ty = ys + STRIP_H - stripHeight(t, stripMax);
    if (t > 0) out.push(`<line class="winmm-sgrid" x1="${L}" x2="${W - R}" y1="${ty.toFixed(1)}" y2="${ty.toFixed(1)}"/>`);
    out.push(`<text class="winmm-tick" x="${L - 6}" y="${(ty + (t === 0 ? 0 : 5)).toFixed(1)}" text-anchor="end">${t}</text>`);
  }
  out.push(`<text class="winmm-axis" x="${L + 4}" y="${ys - 12}">faults per pass (log scale)</text>`);
  out.push(`<text class="winmm-axis" x="${L + PW / 2}" y="${H - 6}" text-anchor="middle">time (passes of the working set manager)</text>`);
  out.push(`</svg>`);
  return out.join("");
}

// --- Readouts --------------------------------------------------------------

function grid(head: string[], rows: string[][]): string {
  const cells = [...head.map((h) => `<span class="winmm-th">${h}</span>`), ...rows.flat().map((c, i) => `<span class="${i % head.length === 0 ? "winmm-rowhead" : "winmm-num"}">${c}</span>`)];
  return `<div class="winmm-grid" role="table">${cells.join("")}</div>`;
}

export function sideChart(frames: number, cap: number, res: Result): string {
  const t = res.totals;
  return chart(
    res,
    frames,
    2,
    [0, 1],
    [],
    STRIP_MAX.side,
    `Simulated frames over time for gcc and bzip2 sharing ${mib(frames)}, working set maximum ${capLabel(cap)}: gcc ${nf(t[0].soft)} soft and ${nf(t[0].hard)} hard faults, bzip2 ${nf(t[1].soft)} soft and ${nf(t[1].hard)} hard faults.`,
  );
}

export function sideReadout(res: Result): string {
  const rows = SIDE.names.map((name, p) => [name, nf(res.totals[p].soft), nf(res.totals[p].hard), nf(res.totals[p].first)]);
  return (
    grid(["Process", "Soft", "Hard", "First touch"], rows) +
    `<p class="winmm-note">The modified page writer wrote ${nf(res.writes)} pages; ${nf(res.repurposed)} standby pages were repurposed.</p>`
  );
}

export function lunchPhases(): PhaseMark[] {
  const passes = lunchPasses();
  const marks: PhaseMark[] = [];
  const labels = ["gcc", "xz job", "", "gcc again"];
  passes.forEach((p, i) => {
    const last = marks[marks.length - 1];
    if (last && labels[p.phase] === last.label && passes[i - 1].phase === p.phase) last.end = i + 1;
    else marks.push({ start: i, end: i + 1, label: labels[p.phase] });
  });
  return marks;
}

export function lunchChart(key: unknown, res: Result): string {
  const c = lunchConfig(key);
  const back = res.phases[3][0];
  return chart(
    res,
    LUNCH.frames,
    2,
    [0],
    lunchPhases(),
    STRIP_MAX.lunch,
    `Simulated frames over time with ${c.short}: when gcc runs again it takes ${nf(back.soft)} soft and ${nf(back.hard)} hard faults.`,
  );
}

export function lunchReadout(res: Result): string {
  const first = res.phases[0][0];
  const back = res.phases[3][0];
  const job = res.phases[1][1];
  const rows = [
    ["gcc, first run", nf(first.soft), nf(first.hard), nf(first.first)],
    ["xz job", nf(job.soft), nf(job.hard), nf(job.first)],
    ["gcc, after the job", nf(back.soft), nf(back.hard), nf(back.first)],
  ];
  return (
    grid(["Run", "Soft", "Hard", "First touch"], rows) +
    `<p class="winmm-note">SuperFetch read ${nf(res.prefetched)} pages back; the modified page writer wrote ${nf(res.writes)} pages.</p>`
  );
}

// --- Whole figure ----------------------------------------------------------

const LEGEND_SIDE = [
  ["winmm-ws0", "gcc working set"],
  ["winmm-sb0", "gcc, trimmed (standby or modified)"],
  ["winmm-ws1", "bzip2 working set"],
  ["winmm-sb1", "bzip2, trimmed"],
  ["winmm-zero", "zeroed or free"],
  ["winmm-soft", "soft faults"],
  ["winmm-hard", "hard faults"],
];

const LEGEND_LUNCH = [
  ["winmm-ws0", "gcc working set"],
  ["winmm-sb0", "gcc, trimmed (standby or modified)"],
  ["winmm-ws1", "xz working set"],
  ["winmm-sb1", "xz, trimmed"],
  ["winmm-zero", "zeroed or free"],
  ["winmm-soft", "gcc soft faults"],
  ["winmm-hard", "gcc hard faults"],
];

const legend = (items: string[][]): string =>
  `<div class="winmm-legend">${items.map(([cls, text]) => `<span class="winmm-key"><span class="winmm-sw ${cls}"></span><span>${esc(text)}</span></span>`).join("")}</div>`;

export function render(props: Props): string {
  const preset = presetFor(props.preset);
  if (preset === "lunch") {
    const c = LUNCH.configs[0];
    const res = runLunch(c.key);
    return `<figure class="winmm" data-preset="lunch" data-config="${c.key}">
<div class="winmm-choices" role="group" aria-label="Standby list policy">${LUNCH.configs
      .map((o) => `<button type="button" name="config-${o.key}" data-config="${o.key}" aria-pressed="${o.key === c.key}" disabled>${esc(o.label)}</button>`)
      .join("")}</div>
${legend(LEGEND_LUNCH)}
<div data-part="chart">${lunchChart(c.key, res)}</div>
<div class="winmm-readout" data-part="readout" aria-live="polite">${lunchReadout(res)}</div>
<figcaption>Simulation, not Windows: a model of the page lists replaying page reference traces of gcc and xz, recorded with Valgrind on Linux, in ${mib(LUNCH.frames)} of simulated memory. gcc runs, sits idle while xz runs and exits, and runs again after ${LUNCH.gap} idle passes. Each pass replays 1,000,000 memory accesses of the running program, then the working set manager ages and trims, the modified page writer runs and free pages are zeroed. The fault strip shows gcc only; the table counts first touches separately from soft faults. SuperFetch here prefetches at once, where Windows reads a few pages per second.</figcaption>
</figure>`;
  }
  const frames = SIDE.frames.start;
  const cap = SIDE.caps[SIDE.capStart];
  const res = runSide(frames, cap);
  return `<figure class="winmm" data-preset="side">
<form class="winmm-controls" autocomplete="off" onsubmit="return false">
<label class="winmm-slider"><span><span>Physical memory</span> <output name="frames-out">${esc(mib(frames))}</output></span><input type="range" name="frames" min="${SIDE.frames.min}" max="${SIDE.frames.max}" step="${SIDE.frames.step}" value="${frames}" aria-valuetext="${esc(mib(frames))}" disabled></label>
<label class="winmm-slider"><span><span>Hard working set maximum</span> <output name="cap-out">${esc(capLabel(cap))}</output></span><input type="range" name="cap" min="0" max="${SIDE.caps.length - 1}" step="1" value="${SIDE.capStart}" aria-valuetext="${esc(capText(cap))}" disabled><span class="winmm-hint" aria-hidden="true"><span>none</span><span>tighter →</span></span></label>
</form>
${legend(LEGEND_SIDE)}
<div data-part="chart">${sideChart(frames, cap, res)}</div>
<div class="winmm-readout" data-part="readout" aria-live="polite">${sideReadout(res)}</div>
<figcaption>Simulation, not Windows: a model of the page lists replaying page reference traces of gcc and bzip2, recorded with Valgrind on Linux. Each pass replays 1,000,000 memory accesses of each program, then the working set manager ages and trims, the modified page writer runs and free pages are zeroed; each program exits when its trace ends. Soft faults find the page on the standby or modified list, hard faults read it from disk, and first touches (demand-zero or image faults) are counted separately.</figcaption>
</figure>`;
}

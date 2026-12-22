// Markup for the Windows page-list figure. The simulation runs once per row
// (a memory size and working set maximum, or a standby-list policy), watching
// every one of gcc's pages. The reader picks a page on the map of gcc's
// pages, and each row draws that page's life under its setting: in the
// working set, on the standby or modified list, repurposed (on disk only),
// and the faults that bring it back. The build renders the starting page with
// the controls disabled; the client reruns the same rows and redraws.

import { esc } from "../../shared/format";
import { TRACES } from "./data";
import {
  afterLunch,
  DISK,
  EV_HARD,
  EV_PREFETCH,
  EV_SOFT,
  EV_WRITE,
  MODIFIED,
  sideBySide,
  simulate,
  STANDBY,
  unpack,
  WS,
  type Life,
  type Pass,
  type ProcSpec,
  type Result,
  type Trace,
} from "./model";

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

// --- The two scenarios -------------------------------------------------------

/** gcc and bzip2 share memory, one epoch each per pass. */
export const SIDE = {
  a: "cc1",
  b: "bzip2",
  names: ["gcc", "bzip2"],
  rows: [
    { key: "m4", frames: 1024, cap: 0, label: "4 MiB" },
    { key: "m8", frames: 2048, cap: 0, label: "8 MiB" },
    { key: "m8cap", frames: 2048, cap: 512, label: "8 MiB, hard maximum 512 pages" },
    { key: "m16", frames: 4096, cap: 0, label: "16 MiB" },
  ],
} as const;

export function runSide(frames: number, cap: number, watch = -1): Result {
  const a = trace(SIDE.a);
  const b = trace(SIDE.b);
  const wsMax = cap === 0 ? Infinity : cap;
  const procs: ProcSpec[] = [
    { trace: a, priority: 5, wsMax },
    { trace: b, priority: 5, wsMax },
  ];
  return simulate(procs, sideBySide(a, b), { frames, priorityLists: true, superfetch: false }, watch);
}

/** gcc runs, sits idle while an xz job runs and exits, then runs again. */
export const LUNCH = {
  user: "cc1",
  job: "xz",
  names: ["gcc", "xz"],
  frames: 4096,
  gap: 4,
  configs: [
    { key: "fifo", label: "One standby list", priorityLists: false, jobPriority: 5, superfetch: false },
    { key: "prio1", label: "Job's pages at priority 1", priorityLists: true, jobPriority: 1, superfetch: false },
    { key: "fetch", label: "SuperFetch", priorityLists: true, jobPriority: 5, superfetch: true },
  ],
} as const;

export const lunchConfig = (k: unknown) => LUNCH.configs.find((c) => c.key === k) ?? LUNCH.configs[0];

export function lunchPasses(): Pass[] {
  return afterLunch(trace(LUNCH.user), trace(LUNCH.job), LUNCH.gap);
}

export function runLunch(key: unknown, watch = -1): Result {
  const c = lunchConfig(key);
  const procs: ProcSpec[] = [
    { trace: trace(LUNCH.user), priority: 5, wsMax: Infinity },
    { trace: trace(LUNCH.job), priority: c.jobPriority, wsMax: Infinity },
  ];
  return simulate(procs, lunchPasses(), { frames: LUNCH.frames, priorityLists: c.priorityLists, superfetch: c.superfetch }, watch);
}

export interface Row {
  key: string;
  label: string;
  run: () => Result;
  /** The row's totals for gcc, shown beside it. */
  totals: (res: Result) => string;
}

export function rowsFor(preset: Preset): Row[] {
  if (preset === "lunch") {
    return LUNCH.configs.map((c) => ({
      key: c.key,
      label: c.label,
      run: () => runLunch(c.key, 0),
      totals: (res) => {
        const back = res.phases[3][0];
        return `gcc's second run: ${nf(back.soft)} soft, ${nf(back.hard)} hard${c.superfetch ? `; ${nf(res.prefetched)} pages prefetched` : ""}`;
      },
    }));
  }
  return SIDE.rows.map((c) => ({
    key: c.key,
    label: c.label,
    run: () => runSide(c.frames, c.cap, 0),
    totals: (res) => `gcc: ${nf(res.totals[0].soft)} soft, ${nf(res.totals[0].hard)} hard`,
  }));
}

/** Where each phase of the scenario starts and ends, in passes. */
export interface PhaseMark {
  start: number;
  end: number;
  label: string;
}

export function phasesFor(preset: Preset): PhaseMark[] {
  if (preset === "side") {
    const nb = trace(SIDE.b).epochs.length;
    const na = trace(SIDE.a).epochs.length;
    return [
      { start: 0, end: nb, label: "gcc and bzip2" },
      { start: nb, end: na, label: "gcc alone" },
    ];
  }
  const passes = lunchPasses();
  // The idle gap is 4 passes of 287, too narrow for a label; the caption gives it.
  const labels = ["gcc", "xz job", "", "gcc again"];
  const marks: PhaseMark[] = [];
  passes.forEach((p, i) => {
    const last = marks[marks.length - 1];
    if (last && last.label === labels[p.phase]) last.end = i + 1;
    else marks.push({ start: i, end: i + 1, label: labels[p.phase] });
  });
  return marks;
}

// --- Per-page summaries --------------------------------------------------------

export interface PageCounts {
  soft: number;
  hard: number;
  prefetch: number;
  write: number;
}

export function pageCounts(life: Life, page: number): PageCounts {
  const c = { soft: 0, hard: 0, prefetch: 0, write: 0 };
  for (let t = 0; t < life.passes; t++) {
    const e = life.events[t * life.pages + page];
    if (e & EV_SOFT) c.soft++;
    if (e & EV_HARD) c.hard++;
    if (e & EV_PREFETCH) c.prefetch++;
    if (e & EV_WRITE) c.write++;
  }
  return c;
}

/** Map colour class per page: 0 no fault after its first touch, 1 soft faults only, 2 one hard fault, 3 two or more. */
export function pageClasses(life: Life): Uint8Array {
  const soft = new Uint8Array(life.pages);
  const hard = new Uint16Array(life.pages);
  for (let t = 0; t < life.passes; t++) {
    const base = t * life.pages;
    for (let p = 0; p < life.pages; p++) {
      const e = life.events[base + p];
      if (e & EV_SOFT) soft[p] = 1;
      if (e & EV_HARD) hard[p]++;
    }
  }
  const out = new Uint8Array(life.pages);
  for (let p = 0; p < life.pages; p++) out[p] = hard[p] >= 2 ? 3 : hard[p] === 1 ? 2 : soft[p] ? 1 : 0;
  return out;
}

/** True if gcc's trace ever writes the page. */
export function written(t: Trace, page: number): boolean {
  for (let e = 0; e < t.epochs.length; e++) {
    const ids = t.epochs[e];
    let lo = 0;
    let hi = ids.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (ids[mid] < page) lo = mid + 1;
      else if (ids[mid] > page) hi = mid - 1;
      else {
        if (t.writes[e][mid]) return true;
        break;
      }
    }
  }
  return false;
}

/**
 * The page the figure opens on: the lowest-numbered page whose life differs
 * the way the scenario's paragraph describes, so the rows disagree at once.
 */
export function startPage(preset: Preset, lives: Life[]): number {
  const n = lives[0].pages;
  const c = (row: number, p: number) => pageCounts(lives[row], p);
  const ok =
    preset === "lunch"
      ? (p: number) => c(0, p).hard > 0 && c(0, p).write > 0 && c(1, p).hard === 0 && c(2, p).prefetch > 0 && c(2, p).hard === 0
      : (p: number) => c(0, p).hard >= 2 && c(1, p).hard >= 1 && c(2, p).soft >= 3 && c(3, p).soft + c(3, p).hard === 0;
  for (let p = 0; p < n; p++) if (ok(p)) return p;
  return 0;
}

// --- The map of gcc's pages --------------------------------------------------

export const COLS = 104;
const CLASS_NAMES = ["no fault after its first touch", "soft faults only", "one hard fault", "two or more hard faults"];

/** The map's paths, one per colour class, and the box around the chosen page. */
export function gridInner(classes: Uint8Array, page: number): string {
  const rows = Math.ceil(classes.length / COLS);
  const d = ["", "", "", ""];
  for (let r = 0; r < rows; r++) {
    let c = 0;
    while (c < COLS && r * COLS + c < classes.length) {
      const k = classes[r * COLS + c];
      let e = c + 1;
      while (e < COLS && r * COLS + e < classes.length && classes[r * COLS + e] === k) e++;
      d[k] += `M${c} ${r}h${e - c}v1h${c - e}z`;
      c = e;
    }
  }
  const x = page % COLS;
  const y = Math.floor(page / COLS);
  return `${d.map((path, k) => (path ? `<path class="wpl-c${k}" d="${path}"/>` : "")).join("")}<rect class="wpl-cur" x="${x - 0.5}" y="${y - 0.5}" width="2" height="2"/>`;
}

export const gridValueText = (classes: Uint8Array, page: number): string => `page ${nf(page)}, ${CLASS_NAMES[classes[page]]} in the checked row`;

export function gridSvg(classes: Uint8Array, page: number, disabled = false): string {
  const rows = Math.ceil(classes.length / COLS);
  return `<svg class="wpl-grid" viewBox="0 0 ${COLS} ${rows}" style="aspect-ratio: ${COLS} / ${rows}" tabindex="${disabled ? -1 : 0}" role="slider" aria-label="gcc's pages, ${COLS} to a row, in order of first touch; arrow keys pick a page" aria-valuemin="0" aria-valuemax="${classes.length - 1}" aria-valuenow="${page}" aria-valuetext="${gridValueText(classes, page)}">${gridInner(classes, page)}</svg>`;
}

export function gridLegend(): string {
  return CLASS_NAMES.map((t, k) => `<span class="wpl-key"><i class="wpl-c${k}"></i>${t}</span>`).join("");
}

// --- One page's life, one row per setting -----------------------------------

const TW = 600;
const TH = 24;
const STATE_CLASS: Record<number, string> = { [WS]: "wpl-s-ws", [STANDBY]: "wpl-s-sb", [MODIFIED]: "wpl-s-mod", [DISK]: "wpl-s-disk" };

export function trackSvg(life: Life, page: number, phases: PhaseMark[]): string {
  const w = TW / life.passes;
  const out: string[] = [];
  for (const ph of phases) if (ph.start > 0) out.push(`<line class="wpl-phase" x1="${(ph.start * w).toFixed(1)}" x2="${(ph.start * w).toFixed(1)}" y1="0" y2="${TH}"/>`);
  let start = 0;
  for (let t = 1; t <= life.passes; t++) {
    const s = life.state[start * life.pages + page];
    if (t === life.passes || life.state[t * life.pages + page] !== s) {
      const cls = STATE_CLASS[s];
      if (cls) {
        const y = s === DISK ? TH / 2 - 1.5 : 5;
        const h = s === DISK ? 3 : TH - 10;
        out.push(`<rect class="${cls}" x="${(start * w).toFixed(2)}" y="${y}" width="${((t - start) * w).toFixed(2)}" height="${h}"/>`);
      }
      start = t;
    }
  }
  const mw = Math.max(1.4, w * 0.8).toFixed(2);
  for (let t = 0; t < life.passes; t++) {
    const e = life.events[t * life.pages + page];
    const x = (t * w + w / 2 - Number(mw) / 2).toFixed(2);
    if (e & EV_HARD) out.push(`<rect class="wpl-hard" x="${x}" y="0" width="${mw}" height="${TH}"/>`);
    else if (e & EV_SOFT) out.push(`<rect class="wpl-soft" x="${x}" y="0" width="${mw}" height="5"/>`);
    if (e & EV_PREFETCH) out.push(`<rect class="wpl-pre" x="${x}" y="${TH - 5}" width="${mw}" height="5"/>`);
  }
  return `<svg class="wpl-track" viewBox="0 0 ${TW} ${TH}" preserveAspectRatio="none" aria-hidden="true">${out.join("")}</svg>`;
}

/** Phase names over the tracks, placed by percentage so they keep their size on any width. */
export function axisHtml(phases: PhaseMark[], passes: number): string {
  const spans = phases.filter((ph) => ph.label).map((ph) => {
    const left = (ph.start / passes) * 100;
    const width = ((ph.end - ph.start) / passes) * 100;
    return `<span class="wpl-ph${ph.start > 0 ? " wpl-ph-cut" : ""}" style="left:${left.toFixed(2)}%;width:${width.toFixed(2)}%">${esc(ph.label)}</span>`;
  });
  return `<div class="wpl-axis" aria-hidden="true">${spans.join("")}</div>`;
}

/** The words for one page under one row, for the row's last cell and for screen readers. */
export function pageLine(life: Life, page: number): string {
  const c = pageCounts(life, page);
  const parts: string[] = [];
  if (c.hard) parts.push(`${c.hard} hard`);
  if (c.soft) parts.push(`${c.soft} soft`);
  if (c.prefetch) parts.push(`prefetched`);
  return parts.length ? parts.join(", ") : "no faults back";
}

export function pageTitle(page: number): string {
  const t = trace(SIDE.a);
  const kind = t.code[page] ? "code page, read from the program image" : written(t, page) ? "data page, written" : "data page, only read";
  return `gcc page ${nf(page)} of ${nf(t.pages)}: ${kind}`;
}

export interface Model {
  preset: Preset;
  rows: Row[];
  results: Result[];
  phases: PhaseMark[];
}

export function model(preset: Preset): Model {
  const rows = rowsFor(preset);
  return { preset, rows, results: rows.map((r) => r.run()), phases: phasesFor(preset) };
}

export function rowsHtml(m: Model, page: number, colorRow: number, disabled = false): string {
  const passes = m.results[0].life!.passes;
  const axis = `<div class="wpl-row wpl-axisrow"><span></span>${axisHtml(m.phases, passes)}<span></span></div>`;
  return (
    axis +
    m.rows
      .map((row, i) => {
        const life = m.results[i].life!;
        return `<div class="wpl-row" data-row="${i}">
<label class="wpl-rowlabel"><input type="radio" name="color" value="${i}"${i === colorRow ? " checked" : ""}${disabled ? " disabled" : ""}><span><b>${esc(row.label)}</b><small>${esc(row.totals(m.results[i]))}</small></span></label>
${trackSvg(life, page, m.phases)}
<span class="wpl-pageline">this page: <span class="wpl-pl">${esc(pageLine(life, page))}</span></span>
</div>`;
      })
      .join("")
  );
}

const TRACK_LEGEND = [
  ["wpl-s-ws", "in the working set"],
  ["wpl-s-sb", "standby list"],
  ["wpl-s-mod", "modified list"],
  ["wpl-s-disk", "frame repurposed, page on disk"],
  ["wpl-soft", "soft fault"],
  ["wpl-hard", "hard fault"],
];

export function render(props: Props = {}): string {
  const preset = presetFor(props.preset);
  const m = model(preset);
  const lives = m.results.map((r) => r.life!);
  const page = startPage(preset, lives);
  const colorRow = 0;
  const legend = [...TRACK_LEGEND, ...(preset === "lunch" ? [["wpl-pre", "prefetched by SuperFetch"]] : [])]
    .map(([cls, t]) => `<span class="wpl-key"><i class="${cls}"></i>${t}</span>`)
    .join("");
  const scenario =
    preset === "lunch"
      ? `gcc runs in ${mib(LUNCH.frames)}, sits idle while xz runs and exits, then runs again.`
      : `gcc and bzip2 share memory and run side by side; bzip2 exits first.`;
  const caption =
    preset === "lunch"
      ? `Simulation, not Windows: a model of the page lists replaying page reference traces of gcc and xz, recorded with Valgrind on Linux, in ${mib(LUNCH.frames)} of simulated memory, with ${LUNCH.gap} idle passes between the job and gcc's return. Each pass replays 1,000,000 memory accesses of the running program, then the working set manager ages and trims, the modified page writer runs and free pages are zeroed. SuperFetch here prefetches at once, where Windows reads a few pages per second.`
      : `Simulation, not Windows: a model of the page lists replaying page reference traces of gcc and bzip2, recorded with Valgrind on Linux. Each pass replays 1,000,000 memory accesses of each program, then the working set manager ages and trims, the modified page writer runs and free pages are zeroed. Soft faults find the page on the standby or modified list; hard faults read it from disk.`;
  return `<figure class="wpl" data-preset="${preset}" data-page="${page}">
<form class="wpl-form" autocomplete="off" onsubmit="return false">
<p class="wpl-scenario">${esc(scenario)} Each row reruns the scenario with one setting; pick a page on the map to follow it through the lists.</p>
<div class="wpl-pick">
<div class="wpl-pagehead"><button type="button" name="prev" aria-label="Previous page" disabled>‹</button><output name="page" aria-live="polite">${esc(pageTitle(page))}</output><button type="button" name="next" aria-label="Next page" disabled>›</button></div>
<div data-part="grid">${gridSvg(pageClasses(lives[colorRow]), page, true)}</div>
<div class="wpl-legend wpl-gridlegend">Map coloured by the checked row: ${gridLegend()}</div>
</div>
<div class="wpl-rows" data-part="rows">${rowsHtml(m, page, colorRow, true)}</div>
<div class="wpl-legend">${legend}</div>
</form>
<figcaption>${esc(caption)}</figcaption>
</figure>`;
}

// Markup for the HyperLogLog set-operations figure. The build sketches the
// opening ranges of the recorded key list, so the page shows the finished
// figure; the client redraws the same parts as the reader drags the ranges.

import { esc, num } from "../../shared/format";
import { HASHES, KEYS } from "./data";
import { estimates, exact, spread, type Estimates, type Range } from "./model";

export const PS = [8, 10, 12, 14];
export const SEEDS = 100;
export const STEP = 100;
export const SW = 600;
export const SH = 96;
export const BAND = { a: [6, 32], strip: [38, 58], b: [64, 90] } as const;

export interface State {
  p: number;
  a: Range;
  b: Range;
  seed: number;
}

export const N = (): number => HASHES.length;
export const xOf = (rank: number): number => (rank / N()) * SW;

const fmt = (x: number) => Math.round(x).toLocaleString("en-US");
const pct = (x: number, digits = 1) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${num(Math.abs(x) * 100, digits)}%`;

export function brushGeometry(r: Range, band: readonly [number, number]) {
  const x0 = xOf(r[0]);
  const x1 = xOf(r[1]);
  return { x0, x1, y: band[0], h: band[1] - band[0] };
}

function brush(set: "a" | "b", r: Range): string {
  const band = set === "a" ? BAND.a : BAND.b;
  const g = brushGeometry(r, band);
  const name = set.toUpperCase();
  const handle = (end: "lo" | "hi", x: number) =>
    `<g class="hll-sets-handle" data-set="${set}" data-drag="${end}" tabindex="0" role="slider" aria-label="${end === "lo" ? "Start" : "End"} of range ${name}" aria-valuemin="1" aria-valuemax="${N()}" aria-valuenow="${end === "lo" ? r[0] + 1 : r[1]}"><rect class="hll-sets-hit" x="${x - 12}" y="${g.y - 4}" width="24" height="${g.h + 8}"/><rect class="hll-sets-grip" x="${x - 3}" y="${g.y}" width="6" height="${g.h}" rx="2"/></g>`;
  return [
    `<g class="hll-sets-brush hll-sets-${set}">`,
    `<g class="hll-sets-body" data-set="${set}" data-drag="body" tabindex="0" role="slider" aria-label="Range ${name}; arrow keys move it" aria-valuemin="1" aria-valuemax="${N()}" aria-valuenow="${r[0] + 1}" aria-valuetext="ranks ${r[0] + 1} to ${r[1]}">`,
    `<rect class="hll-sets-fill" x="${g.x0}" y="${g.y}" width="${g.x1 - g.x0}" height="${g.h}" rx="3"/>`,
    `<text class="hll-sets-letter" x="${(g.x0 + g.x1) / 2}" y="${g.y + g.h / 2}" text-anchor="middle" dominant-baseline="central">${name}</text>`,
    `</g>`,
    handle("lo", g.x0),
    handle("hi", g.x1),
    `</g>`,
  ].join("");
}

export function strip(s: State): string {
  const lo = Math.max(s.a[0], s.b[0]);
  const hi = Math.min(s.a[1], s.b[1]);
  const ticks: string[] = [];
  for (let r = 0; r <= N(); r += 2000) ticks.push(`<line class="hll-sets-tick" x1="${xOf(r)}" x2="${xOf(r)}" y1="${BAND.strip[0]}" y2="${BAND.strip[1]}"/>`);
  return [
    `<svg class="hll-sets-stripsvg" viewBox="-14 0 ${SW + 28} ${SH}" role="group" aria-label="The ${fmt(N())} most viewed pages in rank order, with ranges A above and B below">`,
    `<rect class="hll-sets-keys" x="0" y="${BAND.strip[0]}" width="${SW}" height="${BAND.strip[1] - BAND.strip[0]}"/>`,
    ticks.join(""),
    `<rect class="hll-sets-overlap" data-part="overlap" x="${xOf(lo)}" y="${BAND.strip[0]}" width="${hi > lo ? xOf(hi) - xOf(lo) : 0}" height="${BAND.strip[1] - BAND.strip[0]}"/>`,
    brush("a", s.a),
    brush("b", s.b),
    `</svg>`,
  ].join("");
}

/** One register array as a square of cells, shaded by value; the union panel colors each cell by the sketch it came from. */
export function grid(regs: Uint8Array, vmax: number, from?: { a: Uint8Array; b: Uint8Array }): string {
  const m = regs.length;
  const side = Math.round(Math.sqrt(m));
  const groups = new Map<string, string[]>();
  for (let j = 0; j < m; j++) {
    const v = regs[j];
    if (!v) continue;
    const src = from ? (from.a[j] > from.b[j] ? "a" : from.b[j] > from.a[j] ? "b" : "e") : "x";
    const k = `${src}${v}`;
    let list = groups.get(k);
    if (!list) groups.set(k, (list = []));
    list.push(`M${j % side} ${Math.floor(j / side)}h1v1h-1z`);
  }
  const paths = [...groups.entries()].map(([k, d]) => {
    const v = Number(k.slice(1));
    return `<path class="hll-sets-c${k[0]}" fill-opacity="${(0.15 + (0.85 * v) / vmax).toFixed(3)}" d="${d.join("")}"/>`;
  });
  return `<svg class="hll-sets-gridsvg" viewBox="0 0 ${side} ${side}" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true"><rect class="hll-sets-empty" width="${side}" height="${side}"/>${paths.join("")}</svg>`;
}

export interface Computed {
  sa: Uint8Array;
  sb: Uint8Array;
  su: Uint8Array;
  est: Estimates;
}

export function compute(s: State): Computed {
  return estimates(s.p, HASHES, s.a, s.b, s.seed);
}

export function panels(c: Computed): string[] {
  const vmax = Math.max(1, ...c.su);
  return [grid(c.sa, vmax), grid(c.sb, vmax), grid(c.su, vmax, { a: c.sa, b: c.sb })];
}

export function table(s: State, c: Computed, rms: Estimates | null): string {
  const ex = exact(s.a, s.b);
  const row = (label: string, k: keyof Estimates, note: string) => {
    const e = c.est[k];
    const err = ex[k] ? pct((e - ex[k]) / ex[k]) : `${e >= 0 ? "+" : "−"}${fmt(Math.abs(e))}`;
    const sp = rms ? (ex[k] ? `±${num(rms[k] * 100, 1)}%` : `±${fmt(rms[k])}`) : "…";
    return `<tr data-row="${k}"><th scope="row">${label}<span class="hll-sets-how">${note}</span></th><td>${fmt(e)}</td><td>${fmt(ex[k])}</td><td>${err}</td><td>${sp}</td></tr>`;
  };
  return [
    `<table class="hll-sets-table"><thead><tr><th scope="col">Set</th><th scope="col">Estimate</th><th scope="col">Exact</th><th scope="col">Error</th><th scope="col">RMS over ${SEEDS} hashes</th></tr></thead><tbody>`,
    row("|A|", "a", "sketch of A"),
    row("|B|", "b", "sketch of B"),
    row("|A ∪ B|", "union", "register-wise max"),
    row("|A ∩ B|", "inter", "|A| + |B| − |A ∪ B|"),
    `</tbody></table>`,
  ].join("");
}

export function ranges(s: State): string {
  const ex = exact(s.a, s.b);
  return `<span class="hll-sets-ka">A</span> ranks ${fmt(s.a[0] + 1)}–${fmt(s.a[1])} · <span class="hll-sets-kb">B</span> ranks ${fmt(s.b[0] + 1)}–${fmt(s.b[1])} · overlap ${fmt(ex.inter)} keys`;
}

export function summary(s: State, rms: Estimates | null): string {
  const ex = exact(s.a, s.b);
  const m = 1 << s.p;
  if (!ex.inter) return `The ranges do not overlap, so |A ∩ B| = 0, and the inclusion-exclusion estimate is the difference of three estimates, each with an absolute error of about 1.04·|A ∪ B|/√m ≈ ${fmt((1.04 * ex.union) / Math.sqrt(m))} keys.`;
  const factor = ex.union / ex.inter;
  const lead = `|A ∪ B| / |A ∩ B| = ${num(factor, 1)}. With m = ${m.toLocaleString("en-US")} registers, an absolute error of 1.04·|A ∪ B|/√m would be ${num((factor * 104) / Math.sqrt(m), 1)}% of |A ∩ B|.`;
  if (!rms) return lead;
  return `${lead} Over ${SEEDS} hash functions the measured RMS errors are ${num(rms.union * 100, 1)}% for the union and ${num(rms.inter * 100, 1)}% for the intersection, a ratio of ${num(rms.inter / rms.union, 1)}.`;
}

export interface Props {
  p?: number | string;
  a?: string;
  b?: string;
}

const parseRange = (text: string | undefined, fallback: Range): Range => {
  const m = /^(\d+)\s*[-,]\s*(\d+)$/.exec(text ?? "");
  if (!m) return fallback;
  const lo = Math.max(0, Math.min(N() - STEP, Number(m[1])));
  const hi = Math.max(lo + STEP, Math.min(N(), Number(m[2])));
  return [lo, hi];
};

export function initialState(props: Props): State {
  const p = PS.includes(Number(props.p)) ? Number(props.p) : 10;
  return { p, a: parseRange(props.a, [0, 12000]), b: parseRange(props.b, [8000, 20000]), seed: 0 };
}

export function render(props: Props): string {
  const s = initialState(props);
  const c = compute(s);
  const rms = spread(s.p, HASHES, s.a, s.b, SEEDS);
  const [pa, pb, pu] = panels(c);
  const options = PS.map((p) => `<option value="${p}"${p === s.p ? " selected" : ""}>p = ${p}, m = ${(1 << p).toLocaleString("en-US")}</option>`).join("");
  return [
    `<figure class="hll-sets" data-p="${s.p}" data-a="${s.a.join("-")}" data-b="${s.b.join("-")}">`,
    `<div class="hll-sets-strip" data-part="strip">${strip(s)}</div>`,
    `<div class="hll-sets-axis"><span>rank 1, most viewed</span><span>rank ${fmt(N())}</span></div>`,
    `<p class="hll-sets-ranges" data-part="ranges">${ranges(s)}</p>`,
    `<div class="hll-sets-regs">`,
    `<div class="hll-sets-panel"><span class="hll-sets-ptitle"><span class="hll-sets-ka">A</span> registers</span><div data-part="ga">${pa}</div></div>`,
    `<div class="hll-sets-panel"><span class="hll-sets-ptitle"><span class="hll-sets-kb">B</span> registers</span><div data-part="gb">${pb}</div></div>`,
    `<div class="hll-sets-panel"><span class="hll-sets-ptitle">max of both</span><div data-part="gu">${pu}</div></div>`,
    `</div>`,
    `<div class="hll-sets-controls"><label>Registers <select name="p" disabled>${options}</select></label><button type="button" name="rehash" disabled>Next hash function</button><span class="hll-sets-seed" data-part="seed">recorded MurmurHash64A</span></div>`,
    `<div class="hll-sets-readout" data-part="table">${table(s, c, rms)}</div>`,
    `<p class="hll-sets-summary" data-part="summary">${esc(summary(s, rms))}</p>`,
    `<figcaption>Sketches of the ${fmt(N())} most viewed English Wikipedia pages in one hour of the pageview data, built in the page from each key's recorded 32-bit hash with Ertl's estimator. A darker cell holds a larger register; in the merged sketch, blue and orange cells came from A or B and gray ones were equal. The RMS column repeats the estimate with ${SEEDS} remixed hash functions.</figcaption>`,
    `</figure>`,
  ].join("");
}

export { KEYS };

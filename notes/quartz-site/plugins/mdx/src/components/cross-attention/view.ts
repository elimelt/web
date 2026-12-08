// Drawing for the cross-attention figure, shared by the build (render.ts) and
// the browser (client.ts). It draws from plain arrays, so the build can draw
// the NumPy reference run of the default source and the browser its own run.

import { esc, num } from "../../shared/format";

/** Decoder positions: ten ISO characters and the end token. */
export const ROWS = 11;
export const MAX_SRC = 40;
/** Fewer source characters than this still get this many column widths, so a
 * short date does not stretch into wide cells. */
const MIN_COLS = 20;
const LEFT = 22;
const TOP = 22;
const RH = 18;
const GAP = 7;
const STRIP = 10;
const CROSS_W = 500;
const SELF_W = ROWS * RH;
export const VIEW_H = TOP + ROWS * RH + GAP + STRIP + 2;
export const CROSS_VIEW_W = LEFT + CROSS_W + 2;
export const SELF_VIEW_W = LEFT + SELF_W + 2;
/** Lowest shade of a computed cell, so a near-zero weight still reads as a cell. */
const FLOOR = 0.1;

export interface View {
  /** Token strings by id; 0, 1, 2 are padding, start and end. */
  chars: string[];
  src: number[];
  out: number[];
  top: [number, number][][];
  /** Rows of the shown layer and head, one per decoding step. */
  self: ArrayLike<number>[];
  cross: ArrayLike<number>[];
  step: number;
  layer: number;
  head: number;
}

const START = "▸";
const END = "∎";
/** A token as a one-character label. */
export function glyph(chars: string[], id: number): string {
  if (id === 1) return START;
  if (id === 2) return END;
  const c = chars[id];
  return c === " " ? "␣" : c;
}
const quote = (s: string): string => `‘${esc(s)}’`;
const f2 = (z: number) => +z.toFixed(2);
const shade = (w: number) => (FLOOR + (1 - FLOOR) * Math.sqrt(Math.max(0, w))).toFixed(3);

/** Decoder inputs: the start token, then each output fed back. */
const inputs = (v: View) => [1, ...v.out.slice(0, ROWS - 1)];

function rowLabels(v: View): string {
  const parts: string[] = [];
  for (let t = 0; t < Math.min(v.step, v.out.length); t++) {
    parts.push(`<text class="xa-lab" x="${LEFT - 5}" y="${f2(TOP + (t + 0.5) * RH)}" dy="0.35em" text-anchor="end">${esc(glyph(v.chars, v.out[t]))}</text>`);
  }
  return parts.join("");
}

function currentRow(v: View, width: number): string {
  if (v.step === 0) return "";
  const t = v.step - 1;
  return `<rect class="xa-cur" x="${LEFT}" y="${TOP + t * RH}" width="${f2(width)}" height="${RH}"/>`;
}

export function crossMatrix(v: View): string {
  const S = v.src.length;
  const cw = CROSS_W / Math.max(S, MIN_COLS);
  const x = (u: number) => LEFT + u * cw;
  const parts: string[] = [`<rect class="xa-frame" x="${LEFT}" y="${TOP}" width="${f2(S * cw)}" height="${ROWS * RH}"/>`];
  v.src.forEach((id, u) => {
    parts.push(`<text class="xa-lab" x="${f2(x(u) + cw / 2)}" y="${TOP - 6}" text-anchor="middle">${esc(glyph(v.chars, id))}</text>`);
  });
  parts.push(rowLabels(v));
  for (let t = 0; t < Math.min(v.step, v.out.length); t++) {
    const row = v.cross[t];
    const cells: string[] = [];
    for (let u = 0; u < S; u++) {
      cells.push(`<rect class="xa-w" x="${f2(x(u) + 0.5)}" y="${f2(TOP + t * RH + 0.5)}" width="${f2(cw - 1)}" height="${RH - 1}" fill-opacity="${shade(row[u])}"/>`);
    }
    parts.push(`<g>${cells.join("")}</g>`);
  }
  parts.push(currentRow(v, S * cw));
  // Cross-attention keys and values: computed once, in the encoder pass.
  const sy = TOP + ROWS * RH + GAP;
  parts.push(`<text class="xa-kv" x="${LEFT - 5}" y="${sy + STRIP - 1.5}" text-anchor="end">KV</text>`);
  for (let u = 0; u < S; u++) {
    parts.push(`<rect class="${v.step === 0 ? "xa-new" : "xa-old"}" x="${f2(x(u) + 0.5)}" y="${sy}" width="${f2(cw - 1)}" height="${STRIP}"/>`);
  }
  return svg("xa-chart xa-cross", CROSS_VIEW_W, crossLabel(v), parts);
}

export function selfMatrix(v: View): string {
  const ins = inputs(v);
  const shown = Math.min(v.step, v.out.length);
  const x = (u: number) => LEFT + u * RH;
  const parts: string[] = [`<rect class="xa-frame" x="${LEFT}" y="${TOP}" width="${SELF_W}" height="${ROWS * RH}"/>`];
  for (let u = 0; u < shown; u++) {
    parts.push(`<text class="xa-lab" x="${f2(x(u) + RH / 2)}" y="${TOP - 6}" text-anchor="middle">${esc(glyph(v.chars, ins[u]))}</text>`);
  }
  parts.push(rowLabels(v));
  for (let t = 0; t < shown; t++) {
    const row = v.self[t];
    const cells: string[] = [];
    for (let u = 0; u < shown; u++) {
      const y = TOP + t * RH;
      if (u > t) {
        cells.push(`<rect class="xa-mask" x="${x(u) + 1}" y="${y + 1}" width="${RH - 2}" height="${RH - 2}"/>`);
      } else {
        cells.push(`<rect class="xa-w" x="${x(u) + 0.5}" y="${y + 0.5}" width="${RH - 1}" height="${RH - 1}" fill-opacity="${shade(row[u])}"/>`);
      }
    }
    parts.push(`<g>${cells.join("")}</g>`);
  }
  parts.push(currentRow(v, shown * RH));
  // Self-attention keys and values: one new row per step, the rest from the cache.
  const sy = TOP + ROWS * RH + GAP;
  parts.push(`<text class="xa-kv" x="${LEFT - 5}" y="${sy + STRIP - 1.5}" text-anchor="end">KV</text>`);
  for (let u = 0; u < shown; u++) {
    parts.push(`<rect class="${u === shown - 1 ? "xa-new" : "xa-old"}" x="${x(u) + 0.5}" y="${sy}" width="${RH - 1}" height="${STRIP}"/>`);
  }
  return svg("xa-chart xa-self", SELF_VIEW_W, selfLabel(v), parts);
}

function svg(cls: string, w: number, label: string, parts: string[]): string {
  return `<svg class="${cls}" viewBox="0 0 ${w} ${VIEW_H}" style="aspect-ratio: ${w} / ${VIEW_H}" role="img" aria-label="${esc(label)}">${parts.join("")}</svg>`;
}

/** The two source positions with the largest weight in a row, for the text. */
function strongest(v: View, row: ArrayLike<number>): [number, number][] {
  return Array.from(row, (w, u) => [w, u] as [number, number]).sort((a, b) => b[0] - a[0]).slice(0, 2);
}

function crossLabel(v: View): string {
  const head = `Cross-attention of decoder layer ${v.layer + 1}, head ${v.head + 1}, over ${v.src.length} source characters`;
  if (v.step === 0) return `${head}; no decoding step has run yet.`;
  const t = v.step - 1;
  const desc = strongest(v, v.cross[t]).map(([w, u]) => `position ${u + 1} (${glyph(v.chars, v.src[u])}) ${Math.round(100 * w)}%`).join(", ");
  return `${head}. At step ${v.step}, which emits ${glyph(v.chars, v.out[t])}, the most weight is on ${desc}.`;
}

function selfLabel(v: View): string {
  const shown = Math.min(v.step, v.out.length);
  const head = `Causal self-attention of decoder layer ${v.layer + 1}, head ${v.head + 1}`;
  if (shown === 0) return `${head}; no decoder input exists before the first decoding step.`;
  return `${head}, over ${shown} decoder ${shown === 1 ? "input" : "inputs"}; entries above the diagonal are masked.`;
}

export function stepLabel(k: number): string {
  return k === 0 ? "encode" : `decode ${k}`;
}

/** The greedy output as text, without the end token. */
export function outputText(v: Pick<View, "chars" | "out">): string {
  return v.out
    .filter((id) => id > 2)
    .map((id) => v.chars[id])
    .join("");
}

export function readout(v: View, check: string): string {
  const k = v.step;
  const S = v.src.length;
  const ch = (id: number) => quote(glyph(v.chars, id));
  let first: string;
  let second: string;
  if (k === 0) {
    first = `Encoder pass: the ${S}-character source is encoded once, and each decoder layer projects it to cross-attention keys and values.`;
    second = `Greedy decoding then runs ${v.out.length} ${v.out.length === 1 ? "step" : "steps"}, one character each.`;
  } else {
    const t = k - 1;
    const [best, runner] = v.top[t];
    first =
      `Step ${k}: the decoder reads ${ch(inputs(v)[t])} and emits ${ch(best[0])} (${num(100 * best[1], 1)}%; runner-up ${ch(runner[0])} ${num(100 * runner[1], 1)}%).`;
    const desc = strongest(v, v.cross[t]).map(([w, u]) => `${ch(v.src[u])} at ${u + 1}, ${num(100 * w, 0)}%`).join("; ");
    second = `Cross-attention, layer ${v.layer + 1} head ${v.head + 1}: ${desc}.`;
  }
  const self = Math.min(k, v.out.length);
  const third = `Key/value rows per layer and head: <strong>${S}</strong> for cross-attention, computed once; <strong>${self}</strong> for self-attention, one per step. ${check}`;
  return [first, second, third].map((s) => `<span>${s}</span>`).join(" ");
}

export const checkText = (err: number | null): string =>
  err === null || err < 1e-12
    ? "Step-by-step weights match a teacher-forced pass within 10⁻¹²."
    : `Step-by-step weights differ from a teacher-forced pass by ${err.toExponential(1)}.`;

/** The one-line status under the input: short enough for one line at phone width. */
export function noteText(dropped: string[], empty: boolean, steps: number, ended: boolean): string {
  if (empty) return "Type at least one supported character.";
  if (dropped.length) {
    const kinds = [...new Set(dropped)];
    if (kinds.length <= 2) return `Dropped ${kinds.map((c) => `‘${c === " " ? "␣" : c}’`).join(", ")}: not in the vocabulary.`;
    return `Dropped ${dropped.length} characters not in the vocabulary.`;
  }
  if (!ended) return `No end token after ${steps} steps.`;
  return "";
}

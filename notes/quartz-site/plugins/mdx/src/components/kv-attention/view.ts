// Drawing for the KV-cache attention figure, shared by the build (render.ts)
// and the browser (client.ts). It draws from plain arrays, so the build can
// draw the NumPy reference run and the browser its own run of the model.

import { esc, num } from "../../shared/format";
import { rowCounts, stepOf } from "./model";

export const CELL = 16;
export const MAX_PROMPT = 20;
const LEFT = 18;
const TOP = 18;
const GAP = 7;
const STRIP = 11;

export interface View {
  chars: string[];
  /** Prompt ids followed by the generated ids fed back in. */
  ids: number[];
  P: number;
  G: number;
  /** The final step's choice. */
  next: number;
  /** Attention rows of the shown layer and head; row t has t + 1 weights. */
  rows: ArrayLike<number>[];
  /** Three most probable next characters after each position. */
  top: [number, number][][];
  step: number;
  layer: number;
  head: number;
}

/** A character as a label: space and newline get visible stand-ins. */
export const glyph = (c: string): string => (c === " " ? "␣" : c === "\n" ? "↵" : c);
const quote = (c: string): string => `‘${esc(glyph(c))}’`;

/** Positions present at the end of step k: the prompt, plus one per decode step. */
export const visible = (P: number, k: number): number => P + k;

export function matrix(v: View): string {
  const n = v.P + v.G;
  const shown = visible(v.P, v.step);
  const W = LEFT + n * CELL + 2;
  const Hh = TOP + n * CELL + GAP + STRIP + 2;
  const x = (u: number) => LEFT + u * CELL;
  const y = (t: number) => TOP + t * CELL;
  const parts: string[] = [];
  // Grid frame for every position the run will reach.
  parts.push(`<rect class="ka-frame" x="${x(0)}" y="${y(0)}" width="${n * CELL}" height="${n * CELL}"/>`);
  for (let t = 0; t < shown; t++) {
    const c = v.chars[v.ids[t]];
    parts.push(
      `<text class="ka-lab" x="${x(t) + CELL / 2}" y="${TOP - 5}" text-anchor="middle">${esc(glyph(c))}</text>`,
      `<text class="ka-lab" x="${LEFT - 4}" y="${y(t) + CELL / 2 + 4}" text-anchor="end">${esc(glyph(c))}</text>`,
    );
  }
  for (let t = 0; t < shown; t++) {
    const now = stepOf(v.P, t) === v.step;
    const cls = now ? "ka-row ka-now" : "ka-row";
    const cells: string[] = [];
    const row = v.rows[t];
    for (let u = 0; u < shown; u++) {
      if (u > t) {
        cells.push(`<rect class="ka-mask" x="${x(u) + 0.5}" y="${y(t) + 0.5}" width="${CELL - 1}" height="${CELL - 1}"/>`);
      } else {
        const a = Math.sqrt(Math.max(0, row[u]));
        cells.push(`<rect class="ka-w" x="${x(u) + 0.5}" y="${y(t) + 0.5}" width="${CELL - 1}" height="${CELL - 1}" fill-opacity="${a.toFixed(3)}"/>`);
      }
    }
    parts.push(`<g class="${cls}">${cells.join("")}</g>`);
  }
  // Outline the rows this step computes.
  const first = v.step === 0 ? 0 : v.P + v.step - 1;
  const last = v.step === 0 ? v.P - 1 : first;
  parts.push(
    `<rect class="ka-cur" x="${x(0)}" y="${y(first)}" width="${(last + 1) * CELL}" height="${(last - first + 1) * CELL}"/>`,
  );
  // The K/V cache strip: one cell per position, new this step or read from the cache.
  const sy = y(n) + GAP;
  parts.push(`<text class="ka-lab ka-kv" x="${LEFT - 4}" y="${sy + STRIP - 2}" text-anchor="end">KV</text>`);
  for (let u = 0; u < shown; u++) {
    const isNew = stepOf(v.P, u) === v.step;
    parts.push(`<rect class="${isNew ? "ka-new" : "ka-old"}" x="${x(u) + 1}" y="${sy}" width="${CELL - 2}" height="${STRIP}"/>`);
  }
  return `<svg class="ka-chart" viewBox="0 0 ${W} ${Hh}" style="aspect-ratio: ${W} / ${Hh}" role="img" aria-label="${esc(ariaLabel(v))}">${parts.join("")}</svg>`;
}

function ariaLabel(v: View): string {
  const shown = visible(v.P, v.step);
  const t = shown - 1;
  const row = Array.from(v.rows[t]);
  const order = row.map((w, u) => [w, u] as const).sort((a, b) => b[0] - a[0]).slice(0, 2);
  const desc = order.map(([w, u]) => `position ${u + 1} (${glyph(v.chars[v.ids[u]])}) ${Math.round(100 * w)}%`).join(", ");
  return `Causal attention map of layer ${v.layer + 1}, head ${v.head + 1}, over ${shown} positions; entries above the diagonal are masked. The last row puts the most weight on ${desc}.`;
}

export function stepLabel(k: number): string {
  return k === 0 ? "prefill" : `decode ${k}`;
}

export function readout(v: View, cacheOk: string): string {
  const k = v.step;
  const shown = visible(v.P, k);
  const t = shown - 1;
  const rowWord = (c: number) => (c === 1 ? "row" : "rows");
  const first =
    k === 0
      ? `Prefill: the ${v.P}-character prompt is processed in one pass. Each layer computes ${v.P} key/value ${rowWord(v.P)} per head, and row t of the map is position t attending to positions 1 to t.`
      : `Decode step ${k}: the only new input is ${quote(v.chars[v.ids[t]])} at position ${t + 1}, chosen at the previous step. Each layer computes 1 key/value row per head and reads ${t} from the cache.`;
  const choice = k < v.G ? v.ids[shown] : v.next;
  const top = v.top[t].map(([id, p]) => `${quote(v.chars[id])} ${num(100 * p, 0)}%`).join(", ");
  const second = `Next character: ${top}; greedy decoding takes ${quote(v.chars[choice])}.`;
  const c = rowCounts(v.P, k);
  const third = `Key/value rows computed per layer and head so far: <strong>${c.cached}</strong> with the cache, <strong>${c.recompute}</strong> if every step recomputed its prefix. ${cacheOk}`;
  return [first, second, third].map((s) => `<span>${s}</span>`).join(" ");
}

export const cacheText = (err: number | null): string =>
  err === null
    ? "Cached logits match a full causal forward pass within 10⁻¹²."
    : err < 1e-12
      ? "Cached logits match a full causal forward pass within 10⁻¹²."
      : `Cached logits differ from a full causal forward pass by ${err.toExponential(1)}.`;

// Markup for the shared-scale figure: one row a word, one cell for every 8
// channels, grey for what rounding turned into zero and blue for what it kept.

import { count, esc } from "#lib/format.ts";
import { CHANNELS, LOUD, MAX_OUT, WORDS, type Layer, type View } from "./model.ts";

const BIN = 8;
const ROW = 10;
const LEVELS = 6;
const LOUD_WIDTH = 14;

/** 0 to 1, how dark a number is drawn: its size on a log scale from 1/32 to 32. */
const ink = (v: number): number => (v === 0 ? 0 : Math.min(1, Math.max(0.08, (Math.log2(Math.abs(v)) + 5) / 10)));

/** One path for each darkness, made of runs of neighbouring cells. No cell is fainter than floor. */
export function field(L: Layer, kept: (i: number) => boolean, cls: string, floor: number): string {
  const paths = Array.from({ length: LEVELS }, () => "");
  for (let t = 0; t < L.T; t++) {
    let from = 0;
    let level = -1;
    for (let b = 0; b <= L.N / BIN; b++) {
      let sum = 0;
      if (b < L.N / BIN) for (let j = 0; j < BIN; j++) if (kept(t * L.N + b * BIN + j)) sum += ink(L.X[t * L.N + b * BIN + j]);
      const l = b === L.N / BIN || sum === 0 ? -1 : Math.min(LEVELS - 1, Math.floor((sum / BIN) * 1.7 * LEVELS));
      if (l === level) continue;
      if (level >= 0) paths[level] += `M${from} ${t}h${b - from}`;
      from = b;
      level = l;
    }
  }
  return paths.map((d, l) => (d ? `<path class="${cls}" opacity="${(floor + ((1 - floor) * (l + 1)) / LEVELS).toFixed(2)}" d="${d}"/>` : "")).join("");
}

export const lostField = (L: Layer): string => field(L, () => true, "ss-lost", 0);

export function keptField(L: Layer, v: View): string {
  return field(L, (i) => v.rounded[i] !== 0, "ss-kept", 0.4);
}

export function borders(L: Layer, v: View): string {
  const { words, channels } = v.cut;
  let d = "";
  let e = "";
  for (let t = words; t < L.T; t += words) d += `M0 ${t * ROW}H${L.N}`;
  if (channels >= 2 * BIN) for (let j = channels; j < L.N; j += channels) e += `M${j} 0V${L.T * ROW}`;
  return `<path class="ss-cut" stroke-width="2.4" d="${d}"/><path class="ss-cut" stroke-width="${Math.min(9, channels / 5)}" d="${e}"/>`;
}

export function loudMarks(L: Layer, v: View): string {
  const marks = new Set(v.taken);
  for (const t of LOUD) marks.add(t * L.N + 888);
  return [...marks]
    .map((i) => {
      const x = (i % L.N) - (LOUD_WIDTH - 1) / 2;
      const y = Math.floor(i / L.N) * ROW;
      return `<rect class="${v.taken.includes(i) ? "ss-taken" : "ss-loud"}" x="${x}" y="${y + 1}" width="${LOUD_WIDTH}" height="${ROW - 2}"/>`;
    })
    .join("");
}

export const size = (v: number): string => (Math.abs(v) >= 99.5 ? count(Math.round(Math.abs(v))) : Math.abs(v).toFixed(0));
export function percent(e: number): string {
  const p = e * 100;
  return p < 0.05 ? "0%" : p < 9.95 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
}

export function names(L: Layer, v: View, live: boolean): string {
  const loud = Math.floor(v.loudest / L.N);
  return L.tokens
    .map((w, t) => {
      const n = size(v.largest[t]);
      const word = w.trim() || "␣";
      const cell =
        t === loud && v.taken.length < MAX_OUT
          ? `<button type="button" name="take" title="Take this number out" aria-label="Take ${n} out"${live ? "" : " disabled"}>${n}</button>`
          : `<span>${n}</span>`;
      return `<div class="${LOUD.includes(t) ? "ss-isloud" : ""}"><b>${esc(word)}</b>${cell}</div>`;
    })
    .join("");
}

export function bars(v: View): string {
  return v.error.map((e) => `<div><i style="width:${(Math.min(e, 1) * 100).toFixed(1)}%"></i><span>${percent(e)}</span></div>`).join("");
}

export function readout(v: View): string {
  const n = v.scales;
  const per = v.bits < 8.05 ? "8" : v.bits.toFixed(1).replace(/\.0$/, "");
  return `<b>${count(n)} ${n === 1 ? "scale" : "scales"}</b>, ${per} bits a number. The 22 quiet words are <b>${percent(v.quiet)}</b> wrong on average, “the” ${percent(v.error[LOUD[0]])} and the comma ${percent(v.error[LOUD[1]])}.${v.taken.length ? ` ${v.taken.length === 1 ? "One number is" : `${v.taken.length} numbers are`} kept apart in full. <button type="button" name="back">Put back</button>` : ""}`;
}

export const wordsLabel = (n: number): string => (n === 24 ? "all 24" : String(n));
export const channelsLabel = (n: number): string => (n === 2048 ? "all 2,048" : count(n));

export function render(L: Layer, v: View): string {
  const slider = (name: string, label: string, stops: number[], value: string) =>
    `<label><span>${label} <output name="${name}-out">${value}</output></span><input type="range" name="${name}" min="0" max="${stops.length - 1}" step="1" value="0" aria-valuetext="${value}" disabled></label>`;
  return `<div class="ss-controls">${slider("words", "Words that share a scale", WORDS, wordsLabel(24))}${slider("channels", "Channels that share a scale", CHANNELS, channelsLabel(2048))}<fieldset aria-label="Number format"><label><input type="radio" name="format" value="int8" checked disabled>INT8</label><label><input type="radio" name="format" value="fp8" disabled>FP8</label></fieldset></div>
<div class="ss-grid"><p class="ss-head">word <span>largest</span></p><p class="ss-head">2,048 channels, 8 to a cell</p><p class="ss-head">output wrong by</p>
<div class="ss-names" data-part="names">${names(L, v, false)}</div>
<svg viewBox="0 0 ${L.N} ${L.T * ROW}" preserveAspectRatio="none" role="img" aria-label="The numbers of 24 words. Grey ones were rounded to zero."><g transform="translate(0 ${ROW / 2}) scale(${BIN} ${ROW})">${lostField(L)}<g data-part="kept">${keptField(L, v)}</g></g><g data-part="cuts">${borders(L, v)}</g><g data-part="loud">${loudMarks(L, v)}</g></svg>
<div class="ss-bars" data-part="bars">${bars(v)}</div></div>
<p class="ss-key"><span><i class="ss-lost"></i> rounded to zero</span> <span><i class="ss-kept"></i> kept, darker if larger</span> <span><i class="ss-loud"></i> the two loud numbers</span></p>
<p class="ss-readout" data-part="readout" aria-live="polite">${readout(v)}</p>`;
}

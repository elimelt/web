// Markup for the warp memory-access figure. render() draws the preset's
// starting state with its controls disabled; the client redraws the grid,
// the bank bars and the readout from these functions when a control moves.

import { esc } from "../../shared/format";
import {
  BANKS,
  globalCost,
  ground,
  LANES,
  OFFSET_MAX,
  PITCH_MAX,
  PITCH_MIN,
  PRESETS,
  presetKey,
  reductionStep,
  REDUCTION_STEPS,
  request,
  SECTOR_WORDS,
  SEGMENT_WORDS,
  sharedCost,
  STRIDE_MAX,
  type PresetKey,
  type State,
} from "./model";

const CELL = 10; // viewBox units per word
const GAP = 4; // between sectors in the global view

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function colX(key: PresetKey, col: number): number {
  const sector = PRESETS[key].space === "global" ? Math.floor(col / SECTOR_WORDS) : 0;
  return col * CELL + sector * GAP;
}

export function gridWidth(key: PresetKey): number {
  return colX(key, SEGMENT_WORDS - 1) + CELL;
}

export function gridHtml(key: PresetKey, st: State): string {
  const req = request(key, st);
  const hits = new Set(req.filter((w): w is number => w !== null));
  const space = PRESETS[key].space;
  const g = space === "global" ? globalCost(req) : null;
  const sh = space === "shared" ? sharedCost(req) : null;
  const rows = PRESETS[key].rows;
  // one path per class keeps the markup small: 1,000+ cells per figure
  const paths = new Map<string, string>();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < SEGMENT_WORDS; c++) {
      const w = r * SEGMENT_WORDS + c;
      let cls: string;
      if (hits.has(w)) cls = sh && sh.perBank[w % BANKS] > 1 ? "wa-conflict" : "wa-hit";
      else if (g && g.sectorSet.has(Math.floor(w / SECTOR_WORDS))) cls = "wa-waste";
      else cls = `wa-${ground(key, st, w)}`;
      paths.set(cls, `${paths.get(cls) ?? ""}M${colX(key, c) + 0.5} ${r * CELL + 0.75}h9v8.5h-9z`);
    }
  }
  return [...paths].map(([cls, d]) => `<path class="${cls}" d="${d}"/>`).join("");
}

// The bars' vertical scale: max(4, tallest bar), shared by both shared-memory
// presets so a word is the same height in each until a bar needs more room.
export function barScale(key: PresetKey, st: State): number {
  const floor = PRESETS[key].barMax;
  if (!floor) return 0;
  return Math.max(floor, ...sharedCost(request(key, st)).perBank);
}

export const barScaleText = (scale: number) =>
  `lines at ${[1, 2, 3, 4].map((i) => (scale / 4) * i).join(", ")} words`;

export function barsHtml(key: PresetKey, st: State): string {
  const max = barScale(key, st);
  if (!max) return "";
  const per = sharedCost(request(key, st)).perBank;
  // reference lines at a quarter, half, three quarters and the top of the scale
  const lines = [1, 2, 3, 4]
    .map((i) => `<line class="wa-tick" x1="0" x2="${CELL * BANKS}" y1="${40 - i * 9.5}" y2="${40 - i * 9.5}" vector-effect="non-scaling-stroke"/>`)
    .join("");
  const bars = per
    .map((n, b) => {
      const h = (n / max) * 38;
      return n ? `<rect class="${n > 1 ? "wa-conflict" : "wa-hit"}" x="${b * CELL + 0.5}" y="${40 - h}" width="${CELL - 1}" height="${h}"/>` : "";
    })
    .join("");
  return lines + bars;
}

export function readout(key: PresetKey, st: State): string {
  const req = request(key, st);
  if (key === "stride") {
    const g = globalCost(req);
    const pct = +(g.efficiency * 100).toFixed(1);
    return `Stride ${st.stride}, offset ${st.offset}: the warp's 128 bytes span ${plural(g.sectors, "sector")} in ${plural(g.segments, "segment")}; ${(g.sectors * 32).toLocaleString("en-US")} bytes move and ${pct}% of them are used (ideal: 4 sectors).`;
  }
  const sh = sharedCost(req);
  const banksUsed = sh.perBank.filter((n) => n > 0).length;
  const verdict = sh.wavefronts > 1 ? `${sh.wavefronts} wavefronts (a ${sh.wavefronts}-way conflict)` : "1 wavefront (no conflict)";
  if (key === "tile") {
    const what = st.access === "col" ? "Reading column 0" : "Writing row 0";
    return `${what} of tile[32][${st.pitch}]: 32 words in ${plural(banksUsed, "bank")}, so ${verdict}.`;
  }
  const r = reductionStep(st.kernel, st.step);
  const warps = `${r.warpsIssuing} of 4 warps ${r.warpsIssuing === 1 ? "executes" : "execute"} the add`;
  const lanes = `${r.activeLanes} of 32 lanes ${r.activeLanes === 1 ? "is" : "are"} active`;
  return `Step ${st.step}, s = ${r.s}: ${warps}. In warp 0, ${lanes}, in ${plural(banksUsed, "bank")}, so the load takes ${verdict}.`;
}

const LEGEND: Record<PresetKey, [string, string][]> = {
  stride: [
    ["wa-hit", "word a lane reads"],
    ["wa-waste", "unused part of a transferred sector"],
    ["wa-idle", "not transferred"],
  ],
  tile: [
    ["wa-hit", "accessed, alone in its bank"],
    ["wa-conflict", "accessed, bank shared with other words"],
    ["wa-data", "tile element"],
    ["wa-pad", "padding"],
  ],
  reduction: [
    ["wa-hit", "loaded, alone in its bank"],
    ["wa-conflict", "loaded, bank shared with other words"],
    ["wa-data", "sdata[0..127]"],
  ],
};

const CAPTION: Record<PresetKey, string> = {
  stride:
    "One warp loading the 4-byte elements a[offset + stride × lane]. Each row is one 128-byte segment of global memory, drawn as four sectors of eight words; the 32 rows span the 4 KB that the largest stride and offset reach. Counts follow the sector rule of the CUDA Programming Guide.",
  tile:
    "One warp of the tiled transpose (threadIdx.y + j = 0) on __shared__ float tile[32][pitch]. Each row of the grid is 32 consecutive words, so each column is one bank. The bars count the distinct words each bank must deliver; the tallest bar is the number of wavefronts.",
  reduction:
    "Warp 0 loading sdata[a] for sdata[a] += sdata[b] at one step of Harris's reduction kernels 1 to 3, with 128-thread blocks and the 32 banks of compute capability 5.x and later. The bars count the distinct words each bank must deliver.",
};

function controls(key: PresetKey, st: State): string {
  if (key === "stride") {
    return `<label class="wa-slider"><span>Stride (elements) <output name="stride-out">${st.stride}</output></span><input type="range" name="stride" min="1" max="${STRIDE_MAX}" step="1" value="${st.stride}" aria-valuetext="stride ${st.stride}" disabled></label>
<label class="wa-slider"><span>Offset (elements) <output name="offset-out">${st.offset}</output></span><input type="range" name="offset" min="0" max="${OFFSET_MAX}" step="1" value="${st.offset}" aria-valuetext="offset ${st.offset}" disabled></label>`;
  }
  if (key === "tile") {
    const b = (v: string, label: string) =>
      `<button type="button" data-access="${v}" aria-pressed="${st.access === v}" disabled>${label}</button>`;
    return `<div class="wa-choice" role="group" aria-label="Access">${b("row", "Write a row")}${b("col", "Read a column")}</div>
<label class="wa-slider"><span>Row pitch (words) <output name="pitch-out">${st.pitch}</output></span><input type="range" name="pitch" min="${PITCH_MIN}" max="${PITCH_MAX}" step="1" value="${st.pitch}" aria-valuetext="pitch ${st.pitch} words" disabled></label>`;
  }
  const b = (k: number) => `<button type="button" data-kernel="${k}" aria-pressed="${st.kernel === k}" disabled>Kernel ${k}</button>`;
  const s = reductionStep(st.kernel, st.step).s;
  return `<div class="wa-choice" role="group" aria-label="Kernel">${b(1)}${b(2)}${b(3)}</div>
<label class="wa-slider"><span>Step <output name="step-out">${stepText(st.step, s)}</output></span><input type="range" name="step" min="1" max="${REDUCTION_STEPS}" step="1" value="${st.step}" aria-valuetext="${stepText(st.step, s)}" disabled></label>`;
}

export const stepText = (step: number, s: number) => `${step} of ${REDUCTION_STEPS}, s = ${s}`;

export interface Props {
  preset?: string;
}

export function render(props: Props = {}): string {
  const key = presetKey(props.preset);
  const p = PRESETS[key];
  const st = p.state;
  const text = readout(key, st);
  const legend = LEGEND[key].map(([cls, label]) => `<span class="wa-key"><span class="wa-swatch ${cls}"></span><span>${esc(label)}</span></span>`).join("");
  const axis = p.space === "global" ? ["sector 0", "sector 1", "sector 2", "sector 3"] : ["bank 0", "bank 31"];
  const scale = barScale(key, st);
  const bars = scale
    ? `<div class="wa-axis wa-bars-label" aria-hidden="true"><span>words per bank</span><span data-part="bars-scale">${barScaleText(scale)}</span></div>
<svg class="wa-bars" viewBox="0 0 ${CELL * LANES} 40" preserveAspectRatio="none" aria-hidden="true" data-part="bars">${barsHtml(key, st)}</svg>`
    : "";
  return `<figure class="wa" data-preset="${key}">
<div class="wa-controls">${controls(key, st)}</div>
<svg class="wa-grid" style="--wa-rows:${p.rows}" viewBox="0 0 ${gridWidth(key)} ${p.rows * CELL}" preserveAspectRatio="none" role="img" aria-label="${esc(text)}" data-part="grid">${gridHtml(key, st)}</svg>
${bars}<div class="wa-axis${p.space === "global" ? " wa-axis-sectors" : ""}" aria-hidden="true">${axis.map((a) => `<span>${a}</span>`).join("")}</div>
<div class="wa-legend">${legend}</div>
<p class="wa-readout" data-part="readout" aria-live="polite">${esc(text)}</p>
<figcaption>${esc(CAPTION[key])}</figcaption>
</figure>`;
}

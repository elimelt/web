// Markup for the pruning figure, shared by the build (render.ts) and the
// browser (client.ts). Every weight of one output column is a point at its
// magnitude |w| (x) and its input channel's activation RMS (y), both on log
// scales. Magnitude pruning removes what lies left of a vertical cut; Wanda
// scores |w|·‖x‖, so its cut is a diagonal of slope −1. Points are coloured by
// which of the two keeps them. Pure functions; nothing here imports the data.

import { esc, num } from "../../shared/format";
import { COMPETE, cutScore, prune, removedByColumn, settingsFor, type Compete, type Layer, type Result } from "./model";

export const pct = (v: number) => (v >= 0.995 ? "100%" : v <= 0 ? "0%" : v < 0.001 ? "<0.1%" : `${num(v * 100, v < 0.1 ? 1 : 0)}%`);

export const COMPETE_LABEL: Record<Compete, string> = {
  output: "each output",
  layer: "the whole layer",
  "4:8": "4 of 8 inputs",
  "2:4": "2 of 4 inputs",
};

export interface View {
  compete: Compete;
  level: number; // index into grid; n:m patterns are always 50%
  col: number; // output column drawn
}

export const DEFAULT_VIEW: View = { compete: "output", level: 10, col: 0 };

export interface Both {
  magnitude: Result;
  wanda: Result;
}

export const isNM = (c: Compete) => c === "4:8" || c === "2:4";
export const levelShown = (L: Layer, v: View) => (isNM(v.compete) ? 0.5 : L.grid[v.level]);

// ---- the scatter ----------------------------------------------------------------
export const W = 640;
export const H = 330;
// left leaves room on a phone for the 19px y ticks beside the rotated axis title.
export const M = { left: 76, right: 14, top: 34, bottom: 40 };
/** log10 bounds: |w| from 10⁻⁴ (smaller weights sit on the left edge) to 3; RMS from 0.18 to 2,200. */
export const X = { lo: -4, hi: Math.log10(3) };
export const Y = { lo: -0.75, hi: 3.35 };
/** x of log10|w|, unclamped: the cuts run past the plot and are clipped to it. */
const xRaw = (lw: number) => M.left + ((lw - X.lo) / (X.hi - X.lo)) * (W - M.left - M.right);
/** x of a point: weights below 10⁻⁴ sit on the left edge. */
export const xOf = (lw: number) => xRaw(Math.min(X.hi, Math.max(X.lo, lw)));
export const yOf = (lr: number) => H - M.bottom - ((lr - Y.lo) / (Y.hi - Y.lo)) * (H - M.top - M.bottom);
/** |w| at an x position in the plot, for dragging the cut. */
export const absAt = (x: number) => 10 ** (X.lo + ((x - M.left) / (W - M.left - M.right)) * (X.hi - X.lo));

/** Point classes: kept by both, removed by both, kept by Wanda only, kept by magnitude only. */
export const KINDS = ["both", "neither", "wanda", "magnitude"] as const;
export type Kind = (typeof KINDS)[number];

export function kindOf(km: number, kw: number): Kind {
  return km && kw ? "both" : !km && !kw ? "neither" : kw ? "wanda" : "magnitude";
}

const f1 = (v: number) => (Math.round(v * 10) / 10).toString();

/** The scatter for column v.col, with both cuts and the sparsity handle on the magnitude cut. */
export function scatter(L: Layer, both: Both, v: View, loud: number, live: boolean, uid = "pl"): string {
  const { N, C } = L;
  const c = v.col;
  const paths: Record<Kind, string[]> = { both: [], neither: [], wanda: [], magnitude: [] };
  for (let j = 0; j < N; j++) {
    const i = j * C + c;
    const k = kindOf(both.magnitude.keep[i], both.wanda.keep[i]);
    const x = xOf(Math.log10(Math.max(Math.abs(L.W[i]), 1e-12)));
    const y = yOf(Math.log10(L.rms[j]));
    paths[k].push(`M${Math.round(x)} ${Math.round(y)}h0`);
  }
  const x0 = M.left;
  const x1 = W - M.right;
  const y0 = M.top;
  const y1 = H - M.bottom;
  const out: string[] = [
    `<svg class="pl-plot" viewBox="0 0 ${W} ${H}" role="group" aria-label="The ${N} weights of output column ${c}: magnitude |w| across, the input channel's activation RMS up, both on log scales">`,
    `<clipPath id="${uid}-clip"><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}"/></clipPath>`,
  ];
  for (const [e, t] of [[-4, "10⁻⁴"], [-3, "0.001"], [-2, "0.01"], [-1, "0.1"], [0, "1"]] as [number, string][]) {
    out.push(`<line class="pl-gridline" x1="${f1(xOf(e))}" x2="${f1(xOf(e))}" y1="${y0}" y2="${y1}"/>`);
    out.push(`<text class="pl-tick" x="${f1(xOf(e))}" y="${y1 + 15}" text-anchor="middle">${t}</text>`);
  }
  for (const [e, t] of [[Math.log10(0.3), "0.3"], [0, "1"], [1, "10"], [2, "100"], [3, "1000"]] as [number, string][]) {
    out.push(`<line class="pl-gridline" x1="${x0}" x2="${x1}" y1="${f1(yOf(e))}" y2="${f1(yOf(e))}"/>`);
    out.push(`<text class="pl-tick" x="${x0 - 6}" y="${f1(yOf(e) + 3.5)}" text-anchor="end">${t}</text>`);
  }
  out.push(`<text class="pl-axis" x="${(x0 + x1) / 2}" y="${H - 6}" text-anchor="middle">weight magnitude |w|</text>`);
  out.push(`<text class="pl-axis" transform="translate(14 ${(y0 + y1) / 2}) rotate(-90)" text-anchor="middle">input channel's activation RMS ‖x‖</text>`);
  for (const k of KINDS) out.push(`<path class="pl-pt pl-pt-${k}" d="${paths[k].join("")}"/>`);
  // the loudest channel's weight in this column
  {
    const i = loud * C + c;
    const x = f1(xOf(Math.log10(Math.max(Math.abs(L.W[i]), 1e-12))));
    const y = f1(yOf(Math.log10(L.rms[loud])));
    out.push(`<circle class="pl-loud" cx="${x}" cy="${y}" r="5.5"/>`);
    out.push(`<text class="pl-note" x="${Number(x) + 9}" y="${Number(y) + 4}">channel ${loud}</text>`);
  }
  // the two cuts
  const tm = cutScore(L, "magnitude", v.compete, v.level, c);
  const tw = cutScore(L, "wanda", v.compete, v.level, c);
  out.push(`<g clip-path="url(#${uid}-clip)">`);
  if (tw !== null) {
    const lt = Math.log10(tw);
    // |w|·rms = t is log|w| + log rms = log t: a line of slope −1
    out.push(`<line class="pl-cut pl-cut-wanda" x1="${f1(xRaw(lt - Y.hi))}" y1="${f1(yOf(Y.hi))}" x2="${f1(xRaw(lt - Y.lo))}" y2="${f1(yOf(Y.lo))}"/>`);
  }
  if (tm !== null) {
    const x = f1(xRaw(Math.log10(tm)));
    out.push(`<line class="pl-cut pl-cut-mag" x1="${x}" x2="${x}" y1="${y0}" y2="${y1}"/>`);
  }
  out.push(`</g>`);
  if (tw !== null) {
    const lt = Math.log10(tw);
    // label where the diagonal meets the band of ordinary channels (RMS about 1)
    const xl = xRaw(lt - 0.35);
    if (xl > x0 + 10 && xl < x1 - 60) out.push(`<text class="pl-cutlab pl-cutlab-wanda" x="${f1(xl + 6)}" y="${f1(yOf(0.35) - 6)}">Wanda cut</text>`);
  }
  // the handle: on the magnitude cut, or parked at the left edge when nothing is cut
  if (!isNM(v.compete)) {
    const hx = tm !== null ? xOf(Math.log10(tm)) : x0;
    const s = L.grid[v.level];
    const focus = live ? ` tabindex="0"` : ` aria-disabled="true"`;
    out.push(
      `<g class="pl-handle" role="slider"${focus} aria-label="Sparsity" aria-valuemin="0" aria-valuemax="${L.grid.length - 1}" aria-valuenow="${v.level}" aria-valuetext="${pct(s)} of weights removed" transform="translate(${f1(hx)} ${y0})">` +
        `<rect class="pl-grip" x="-2.4em" y="-1.95em" width="4.8em" height="1.5em" rx="0.35em"/>` +
        `<text class="pl-grip-text" x="0" y="-0.85em" text-anchor="middle">${pct(s)} cut</text>` +
        `<path class="pl-grip-tip" d="M-5 -5h10l-5 5z"/>` +
        `</g>`,
    );
  } else {
    out.push(`<text class="pl-note" x="${x1}" y="${y0 - 10}" text-anchor="end">n:m groups have no single cut; every group of ${v.compete === "2:4" ? 4 : 8} loses half</text>`);
  }
  out.push(`</svg>`);
  return out.join("");
}

// ---- the comparison group and the columns ---------------------------------------

export function competeButtons(v: View): string {
  return COMPETE.map((c) => `<button type="button" name="compete" value="${c}" aria-pressed="${c === v.compete}" disabled>${esc(COMPETE_LABEL[c])}</button>`).join("");
}

/** One button per output column, with the share of its weights each score removes. */
export function columns(L: Layer, both: Both, v: View, live: boolean): string {
  const rm = removedByColumn(L, both.magnitude.keep);
  const rw = removedByColumn(L, both.wanda.keep);
  const bar = (cls: string, f: number) => `<span class="pl-cbar ${cls}" style="--f:${f.toFixed(3)}"></span>`;
  return Array.from({ length: L.C }, (_, c) => {
    const label = `Output column ${c + 1}: magnitude removes ${pct(rm[c])}, Wanda ${pct(rw[c])}`;
    return `<button type="button" name="col" value="${c}" aria-pressed="${c === v.col}" aria-label="${esc(label)}" title="${esc(label)}"${live ? "" : " disabled"}><span class="pl-cbars">${bar("pl-m", rm[c])}${bar("pl-w", rw[c])}</span><span class="pl-cnum">${c + 1}</span></button>`;
  }).join("");
}

export function readout(L: Layer, both: Both, v: View, loud: number): string {
  const c = v.col;
  const rm = removedByColumn(L, both.magnitude.keep)[c];
  const rw = removedByColumn(L, both.wanda.keep)[c];
  const keptLoud = (r: Result) => Math.round(r.keptByChannel[loud] * L.C);
  return [
    `Output column ${c + 1}: magnitude removes ${pct(rm)} of its ${L.N} weights, Wanda ${pct(rw)}.`,
    `Output error over the ${L.C} columns: <span class="pl-k-m">magnitude <strong>${pct(both.magnitude.relErr)}</strong></span>, <span class="pl-k-w">Wanda <strong>${pct(both.wanda.relErr)}</strong></span>.`,
    `Channel ${loud} (activation RMS ${num(L.rms[loud], 0)}) keeps ${keptLoud(both.magnitude)} of its ${L.C} weights under magnitude pruning and ${keptLoud(both.wanda)} under Wanda.`,
  ].join(" ");
}

/** Per-token output error, magnitude above Wanda, on one scale: the largest error in view. */
export function chips(L: Layer, both: Both): string {
  const top = Math.max(1e-9, ...both.magnitude.tokenErr, ...both.wanda.tokenErr);
  return L.tokens
    .map((tok, t) => {
      const em = both.magnitude.tokenErr[t];
      const ew = both.wanda.tokenErr[t];
      const shown = tok.trim() === "" ? "␣" : tok.trim();
      const text = `${shown}: magnitude ${pct(em)}, Wanda ${pct(ew)} output error`;
      return `<li title="${esc(text)}"><span class="pl-tok">${esc(shown)}</span><span class="pl-tbar pl-m" style="--f:${(em / top).toFixed(3)}"></span><span class="pl-tbar pl-w" style="--f:${(ew / top).toFixed(3)}"></span><span class="pl-sr">${esc(text)}</span></li>`;
    })
    .join("");
}

export const LEGEND = [
  `<p class="pl-legend" aria-hidden="true">`,
  `<span><i class="pl-dot pl-pt-both"></i>kept by both</span>`,
  `<span><i class="pl-dot pl-pt-wanda"></i>kept by Wanda only</span>`,
  `<span><i class="pl-dot pl-pt-magnitude"></i>kept by magnitude only</span>`,
  `<span><i class="pl-dot pl-pt-neither"></i>removed by both</span>`,
  `<span><i class="pl-line pl-cut-mag"></i>magnitude cut (drag it)</span>`,
  `<span><i class="pl-line pl-cut-wanda"></i>Wanda cut</span>`,
  `</p>`,
].join("");

// ---- everything that changes with the view ----------------------------------------

export function pruneBoth(L: Layer, v: View): Both {
  return {
    magnitude: prune(L, settingsFor("magnitude", v.compete, v.level)),
    wanda: prune(L, settingsFor("wanda", v.compete, v.level)),
  };
}

/** Everything that changes with the view, as the build draws it and the browser redraws it. */
export function parts(L: Layer, v: View, loud: number, live: boolean, uid = "pl") {
  const both = pruneBoth(L, v);
  return {
    plot: scatter(L, both, v, loud, live, uid),
    cols: columns(L, both, v, live),
    readout: readout(L, both, v, loud),
    chips: chips(L, both),
  };
}

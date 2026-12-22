// Build-time markup and the pure drawing functions of the MinHash and LSH
// figure: the (r, b) plane on which the reader picks a banding, one recorded
// pair's agreements laid out in that banding, and every similarity bin's
// measured candidate share against the S-curve.

import { esc, num } from "../../shared/format";
import initialJson from "../../../../../../content/algorithms/probabilistic/minhash-experiments/initial.json";
import metaJson from "../../../../../../content/algorithms/probabilistic/minhash-experiments/meta.json";
import { bandHits, BINS, K, sCurve, threshold, type Bin } from "./model";

interface Full {
  candidates: number;
  recall08: number;
  recall05: number;
  candGe08: number;
  candLt03: number;
}
interface Meta {
  pairs: number;
  docs: number;
  allPairs: number;
  pairsGe08: number;
  full: Record<string, Full>;
}
export const META = metaJson as Meta;
const INITIAL = initialJson as { b: number; r: number; J: number[]; matches: number[]; candidate: number[]; bins: Bin[]; pair: number; eq: string };

export const DEFAULT_B = INITIAL.b;
export const DEFAULT_R = INITIAL.r;

export interface View {
  b: number;
  r: number;
  J: ArrayLike<number>;
  estimate: ArrayLike<number>;
  candidate: ArrayLike<number>;
  bins: Bin[];
}

const fmt = (v: number) => Math.round(v).toLocaleString("en-US");
const pct = (v: number, d = 1) => `${num(100 * v, d)}%`;

/** Measured candidate fraction per similarity bin against the S-curve 1 - (1 - s^r)^b. */
export function curveChart(v: View, narrow: boolean, selBin = -1): string {
  const W = narrow ? 360 : 600;
  const L = { left: narrow ? 40 : 48, right: 14, top: 12 };
  const ph = narrow ? 170 : 190;
  const H = L.top + ph + 34;
  const pw = W - L.left - L.right;
  const x = (s: number) => L.left + s * pw;
  const y = (p: number) => L.top + (1 - p) * ph;
  const parts: string[] = [];
  for (let g = 0; g <= 1.0001; g += 0.25) {
    parts.push(`<line class="ml-grid" x1="${L.left}" x2="${W - L.right}" y1="${y(g).toFixed(1)}" y2="${y(g).toFixed(1)}"/>`);
    parts.push(`<text class="ml-tick" x="${L.left - 6}" y="${(y(g) + 4).toFixed(1)}" text-anchor="end">${num(g, 2)}</text>`);
  }
  for (let g = 0; g <= 1.0001; g += 0.2) {
    parts.push(`<line class="ml-grid" x1="${x(g).toFixed(1)}" x2="${x(g).toFixed(1)}" y1="${L.top}" y2="${L.top + ph}"/>`);
    parts.push(`<text class="ml-tick" x="${x(g).toFixed(1)}" y="${L.top + ph + 15}" text-anchor="middle">${num(g, 1)}</text>`);
  }
  const th = threshold(v.b, v.r);
  if (th <= 1) {
    parts.push(`<line class="ml-th" x1="${x(th).toFixed(1)}" x2="${x(th).toFixed(1)}" y1="${L.top}" y2="${L.top + ph}"/>`);
    // Left of the threshold the curve is low, so the label sits at the top on
    // that side; for a threshold near 0 it moves to the bottom right instead.
    const left = th >= 0.3;
    parts.push(`<text class="ml-tick ml-th-label" x="${(x(th) + (left ? -5 : 5)).toFixed(1)}" y="${left ? L.top + 12 : L.top + ph - 8}" text-anchor="${left ? "end" : "start"}">(1/b)<tspan dy="-4" font-size="80%">1/r</tspan><tspan dy="4"> = ${num(th, 3)}</tspan></text>`);
  }
  const pts: string[] = [];
  for (let i = 0; i <= 200; i++) {
    const s = i / 200;
    pts.push(`${x(s).toFixed(1)},${y(sCurve(s, v.b, v.r)).toFixed(1)}`);
  }
  parts.push(`<polyline class="ml-curve" points="${pts.join(" ")}"/>`);
  v.bins.forEach((bin, j) => {
    if (!bin.pairs) return;
    const cx = x((j + 0.5) / BINS).toFixed(1);
    const cy = y(bin.candidates / bin.pairs).toFixed(1);
    const label = `Similarity ${num(j / BINS, 2)} to ${num((j + 1) / BINS, 2)}: ${bin.candidates} of ${bin.pairs} pairs are candidates. Show a pair from this bin.`;
    parts.push(
      `<g class="ml-bin${j === selBin ? " ml-sel" : ""}" data-bin="${j}" role="button" tabindex="-1" aria-label="${esc(label)}" aria-pressed="${j === selBin}"><circle class="ml-hit" cx="${cx}" cy="${cy}" r="11"/><circle class="ml-point" cx="${cx}" cy="${cy}" r="${j === selBin ? 6 : 4}"/></g>`,
    );
  });
  parts.push(`<text class="ml-axis" x="${L.left + pw / 2}" y="${H - 3}" text-anchor="middle">Jaccard similarity of the pair</text>`);
  const aria = `Share of pairs that become candidates in each similarity bin with ${v.b} bands of ${v.r} rows, against the curve 1 - (1 - s^${v.r})^${v.b}.`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(aria)}">${parts.join("")}</svg>`;
}

/** The b·r ≤ K settings on a log-log plane, with contours of the threshold (1/b)^(1/r) and the setting in use. */
export const PLANE = { W: 300, H: 250, left: 36, right: 12, top: 12, bottom: 34, R: 5, B: 8 };
export const planeX = (r: number) => PLANE.left + (Math.log2(r) / PLANE.R) * (PLANE.W - PLANE.left - PLANE.right);
export const planeY = (b: number) => PLANE.top + (1 - Math.log2(b) / PLANE.B) * (PLANE.H - PLANE.top - PLANE.bottom);
/** The (r, b) under a point of the plane, before rounding. */
export const planeAt = (x: number, y: number) => ({
  r: 2 ** (((x - PLANE.left) / (PLANE.W - PLANE.left - PLANE.right)) * PLANE.R),
  b: 2 ** ((1 - (y - PLANE.top) / (PLANE.H - PLANE.top - PLANE.bottom)) * PLANE.B),
});

export function plane(b: number, r: number): string {
  const { W, H, left, right, top, bottom } = PLANE;
  const parts: string[] = [];
  // Feasible settings: b * r <= K.
  parts.push(`<path class="ml-feasible" d="M${planeX(1)} ${planeY(1)}L${planeX(32)} ${planeY(1)}L${planeX(32)} ${planeY(K / 32)}L${planeX(1)} ${planeY(K)}Z"/>`);
  for (const rr of [1, 2, 4, 8, 16, 32]) {
    parts.push(`<line class="ml-grid" x1="${planeX(rr).toFixed(1)}" x2="${planeX(rr).toFixed(1)}" y1="${top}" y2="${H - bottom}"/>`);
    parts.push(`<text class="ml-tick" x="${planeX(rr).toFixed(1)}" y="${H - bottom + 14}" text-anchor="middle">${rr}</text>`);
  }
  for (const bb of [1, 4, 16, 64, 256]) {
    parts.push(`<line class="ml-grid" x1="${left}" x2="${W - right}" y1="${planeY(bb).toFixed(1)}" y2="${planeY(bb).toFixed(1)}"/>`);
    parts.push(`<text class="ml-tick" x="${left - 5}" y="${(planeY(bb) + 4).toFixed(1)}" text-anchor="end">${bb}</text>`);
  }
  parts.push(`<text class="ml-axis" x="${(left + W - right) / 2}" y="${H - 3}" text-anchor="middle">rows per band, r</text>`);
  parts.push(`<text class="ml-axis" transform="translate(10 ${(top + H - bottom) / 2}) rotate(-90)" text-anchor="middle">bands, b</text>`);
  // Contours: (1/b)^(1/r) = t, that is b = t^-r, inside the feasible region.
  for (const t of [0.3, 0.5, 0.7, 0.9]) {
    const pts: string[] = [];
    let last: [number, number] | null = null;
    for (let k = 0; k <= 100; k++) {
      const rr = 2 ** ((k / 100) * PLANE.R);
      const bb = t ** -rr;
      if (bb > K / rr || bb > K) break;
      pts.push(`${planeX(rr).toFixed(1)},${planeY(bb).toFixed(1)}`);
      last = [planeX(rr), planeY(bb)];
    }
    if (pts.length < 2 || !last) continue;
    parts.push(`<polyline class="ml-contour" points="${pts.join(" ")}"/>`);
    parts.push(`<text class="ml-contour-label" x="${(last[0] - 4).toFixed(1)}" y="${(last[1] - 4).toFixed(1)}" text-anchor="end">${num(t, 1)}</text>`);
  }
  for (const key of Object.keys(META.full)) {
    const [bb, rr] = key.split("x").map(Number);
    parts.push(`<circle class="ml-measured" cx="${planeX(rr).toFixed(1)}" cy="${planeY(bb).toFixed(1)}" r="3"><title>${bb} bands of ${rr}: measured on the full crawl</title></circle>`);
  }
  parts.push(`<circle class="ml-now" cx="${planeX(r).toFixed(1)}" cy="${planeY(b).toFixed(1)}" r="6"/>`);
  const tx = planeX(r) > W - 90 ? planeX(r) - 9 : planeX(r) + 9;
  parts.push(`<text class="ml-now-label" x="${tx.toFixed(1)}" y="${(planeY(b) - 7).toFixed(1)}" text-anchor="${planeX(r) > W - 90 ? "end" : "start"}">${b} × ${r}</text>`);
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${parts.join("")}</svg>`;
}

/** One pair's first b·r agreements as b rows of r, a band that agrees in all r rows marked. */
export const GRID = { W: 280, H: 250, cell: 22 };
export function grid(agree: (t: number) => boolean, b: number, r: number): string {
  const hits = bandHits(agree, b, r);
  const cw = Math.min(GRID.cell, (GRID.W - 24) / r);
  const ch = Math.min(GRID.cell, GRID.H / b);
  const gap = Math.min(1.5, cw / 6, ch / 6);
  const x0 = Math.max(0, (GRID.W - 16 - r * cw) / 2);
  const parts: string[] = [];
  for (let band = 0; band < b; band++) {
    const y = band * ch;
    if (hits[band]) parts.push(`<rect class="ml-hitband" x="${x0.toFixed(2)}" y="${y.toFixed(2)}" width="${(r * cw).toFixed(2)}" height="${ch.toFixed(2)}"/>`);
    for (let j = 0; j < r; j++) {
      const t = band * r + j;
      parts.push(`<rect class="${agree(t) ? "ml-agree" : "ml-dis"}" x="${(x0 + j * cw + gap / 2).toFixed(2)}" y="${(y + gap / 2).toFixed(2)}" width="${(cw - gap).toFixed(2)}" height="${(ch - gap).toFixed(2)}"/>`);
    }
    if (hits[band] && ch >= 6) parts.push(`<text class="ml-check" x="${(x0 + r * cw + 5).toFixed(1)}" y="${(y + ch / 2 + 4).toFixed(1)}">✓</text>`);
  }
  const n = hits.filter(Boolean).length;
  const aria = `${b} bands of ${r}: ${n} band${n === 1 ? "" : "s"} agree in every row.`;
  return `<svg viewBox="0 0 ${GRID.W} ${GRID.H}" role="img" aria-label="${aria}">${parts.join("")}</svg>`;
}

/** What the grid shows, in words. */
export function pairText(J: number, agree: (t: number) => boolean, b: number, r: number, bin: number, at: number, size: number): string {
  const k = b * r;
  let m = 0;
  for (let t = 0; t < k; t++) if (agree(t)) m++;
  const hits = bandHits(agree, b, r).filter(Boolean).length;
  const verdict = hits
    ? `${hits} of ${b} band${b === 1 ? "" : "s"} agree in all ${r} row${r === 1 ? "" : "s"}, so the pair is a <strong>candidate</strong>.`
    : `No band agrees in all ${r} row${r === 1 ? "" : "s"}, so the pair is <strong>not a candidate</strong>.`;
  return `Pair ${at + 1} of ${size} with similarity ${num(bin / BINS, 2)} to ${num((bin + 1) / BINS, 2)}: <i>J</i> = ${num(J, 3)}. Of its first ${k} MinHash values ${m} agree (estimate ${num(m / k, 3)}). ${verdict}${k < K ? ` The other ${K - k} hash functions are unused.` : ""}`;
}

function count(v: View, test: (s: number) => boolean): { pairs: number; cand: number } {
  let pairs = 0;
  let cand = 0;
  for (let i = 0; i < v.J.length; i++) {
    if (test(v.J[i])) {
      pairs++;
      cand += v.candidate[i] ? 1 : 0;
    }
  }
  return { pairs, cand };
}

export function readout(v: View): string {
  const k = v.b * v.r;
  const hi = count(v, (s) => s >= 0.8);
  const lo = count(v, (s) => s < 0.3);
  let sq = 0;
  for (let i = 0; i < v.J.length; i++) sq += (v.estimate[i] - v.J[i]) ** 2;
  const rmse = Math.sqrt(sq / v.J.length);
  const full = META.full[`${v.b}x${v.r}`];
  const fullText = full
    ? `<p>On the full crawl of ${fmt(META.docs)} pages, these settings made ${fmt(full.candidates)} candidate pairs out of ${fmt(META.allPairs)}, ${pct(full.candidates / META.allPairs, 3)} of all pairs, and found ${pct(full.recall08, 2)} of the ${fmt(META.pairsGe08)} pairs with similarity 0.8 or more.</p>`
    : "";
  return (
    `<p>With ${v.b} band${v.b === 1 ? "" : "s"} of ${v.r} row${v.r === 1 ? "" : "s"}, using ${k} of the ${K} hash functions, ${fmt(count(v, () => true).cand)} of the ${fmt(v.J.length)} pairs are candidates: <strong>${fmt(hi.cand)} of ${fmt(hi.pairs)}</strong> with similarity 0.8 or more and <strong>${fmt(lo.cand)} of ${fmt(lo.pairs)}</strong> below 0.3. ` +
    `The MinHash estimate from the same ${k} functions is off by ${num(rmse, 3)} on average (root mean square).</p>` +
    fullText
  );
}

/** The pair drawn before the script loads, and its agreement bits. */
export const INITIAL_PAIR = INITIAL.pair;
export const initialAgree = (t: number) => INITIAL.eq[t] === "1";
export const binOf = (J: number) => Math.min(BINS - 1, Math.floor(J * BINS));

export function initialView(): View {
  return {
    b: INITIAL.b,
    r: INITIAL.r,
    J: INITIAL.J.map((j) => j / 1e4),
    estimate: INITIAL.matches.map((m) => m / (INITIAL.b * INITIAL.r)),
    candidate: INITIAL.candidate,
    bins: INITIAL.bins.map((bin, j) => ({ ...bin, lo: j / BINS, hi: (j + 1) / BINS })),
  };
}

export function render(props: { base?: string }): string {
  const base = props.base ?? "";
  const v = initialView();
  const J = v.J[INITIAL_PAIR];
  const bin = binOf(J);
  const inBin: number[] = [];
  for (let i = 0; i < v.J.length; i++) if (binOf(v.J[i]) === bin) inBin.push(i);
  const at = inBin.indexOf(INITIAL_PAIR);
  return [
    `<figure class="ml" data-base="${esc(base)}" data-b="${v.b}" data-r="${v.r}" data-pair="${INITIAL_PAIR}">`,
    `<div class="ml-top">`,
    `<div class="ml-col">`,
    `<p class="ml-title">Banding: <output name="setting">${v.b} bands of ${v.r} rows</output></p>`,
    `<div class="ml-plane" data-part="plane" role="group" tabindex="-1" aria-label="Choose the number of bands b and rows per band r. Arrow keys change r (left, right) and b (up, down); Page Up and Page Down double or halve b.">${plane(v.b, v.r)}</div>`,
    `<p class="ml-note">Settings with <i>b</i>·<i>r</i> ≤ ${K}; lines of equal threshold (1/<i>b</i>)<sup>1/<i>r</i></sup>; open circles were measured on the full crawl.</p>`,
    `</div>`,
    `<div class="ml-col">`,
    `<p class="ml-title ml-pairnav"><button type="button" name="prev" aria-label="Previous pair in this bin" disabled>‹</button><span>One pair's MinHash agreements</span><button type="button" name="next" aria-label="Next pair in this bin" disabled>›</button></p>`,
    `<div class="ml-grid-box" data-part="grid">${grid(initialAgree, v.b, v.r)}</div>`,
    `</div>`,
    `</div>`,
    `<p class="ml-pairtext" data-part="pair" aria-live="polite">${pairText(J, initialAgree, v.b, v.r, bin, at, inBin.length)}</p>`,
    `<p class="ml-title">Share of pairs that become candidates, by similarity</p>`,
    `<div class="ml-legend"><span class="ml-key ml-key-curve">1 − (1 − <i>s</i><sup><i>r</i></sup>)<sup><i>b</i></sup></span><span class="ml-key ml-key-point">measured, ${BINS} bins of about 100 pairs (pick one to see its pairs)</span></div>`,
    `<div class="ml-chart" data-part="curve">${curveChart(v, false, bin)}</div>`,
    `<div class="ml-readout" data-part="readout" aria-live="polite">${readout(v)}</div>`,
    `<figcaption>Each pair is two front pages from the crawl, ${fmt(META.pairs)} pairs in all, 100 drawn from each similarity bin of width 0.05, with no page in two pairs. Their ${K} MinHash agreements were recorded once; the figure groups the first <i>b</i>·<i>r</i> of them into <i>b</i> bands of <i>r</i> (filled cells agree) and marks a pair as a candidate when all <i>r</i> agree in at least one band.</figcaption>`,
    `</figure>`,
  ].join("");
}

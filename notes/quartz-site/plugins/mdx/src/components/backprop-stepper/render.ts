// Markup for the backpropagation figure: the trained 4-4-3 network with every
// weight's derivative drawn at once for one input. The build renders the first
// test flower with the steepest edge selected, so the page shows the finished
// figure before any script runs; the client redraws the same parts with these
// functions when an input is dragged or another edge is selected.

import { esc, num } from "../../shared/format";
import {
  CLASSES,
  FLOWERS,
  N_HID,
  N_IN,
  N_OUT,
  RANGE_CM,
  SHORT,
  analytic,
  central,
  compute,
  edgeIds,
  getParam,
  parse,
  relErr,
  steepest,
  toCm,
  trained,
  type Params,
  type ParamId,
  type Pass,
} from "./model";

export interface Props {
  flower?: unknown;
  param?: unknown;
}

const SUB = "₀₁₂₃₄₅₆₇₈₉";
const sub = (n: number) => String(n).replace(/\d/g, (d) => SUB[Number(d)]);
const SUP: Record<string, string> = { "−": "⁻", "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };

/** 2.1 × 10⁻¹⁰, with `digits` decimals in the mantissa */
export function sci(v: number, digits = 1): string {
  if (v === 0) return "0";
  let e = Math.floor(Math.log10(Math.abs(v)));
  let m = v / 10 ** e;
  // 9.96 rounds to 10.0: carry into the exponent
  if (Math.abs(Number(m.toFixed(digits))) >= 10) {
    e += 1;
    m = v / 10 ** e;
  }
  return `${num(m, digits)} × 10${String(e).replace(/./g, (c) => SUP[c] ?? c)}`;
}

/** 2.6×10⁻⁴: the diagram's short form, without spaces. */
const sciTight = (v: number): string => sci(v).replace(/ /g, "");

/** A δ label under a unit: three decimals down to 0.01, then two significant figures in scientific form. */
export function dLabel(v: number): string {
  if (v === 0) return "0";
  return Math.abs(v) >= 0.01 ? num(v, 3) : sciTight(v);
}

/**
 * The prediction ŷ with enough decimals that ŷ − y, done on the shown digits,
 * gives the shown δ = ŷ − y (g3 keeps two or three significant figures of it).
 */
export function pShown(p: number): string {
  const gap = Math.min(p, 1 - p);
  if (!(gap > 0)) return num(p, 3);
  const e = Math.floor(Math.log10(gap));
  const d = Math.max(3, 2 - e);
  return num(p, Math.min(d, 12));
}

/** Three decimals for an activation or input that multiplies a δ in a readout. */
const f3 = (v: number) => num(v, 3);
const f2 = (v: number) => num(Math.abs(v) < 0.005 ? 0 : v, 2);

/**
 * Three decimals from 0.1 up, three significant figures below (scientific
 * form under 10⁻⁴), so a product of two shown values agrees with the shown
 * result to about its last digit.
 */
export function g3(v: number): string {
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 0.1) return num(v, 3);
  if (a < 1e-4) return sci(v, 2);
  return num(v, Math.min(6, 2 - Math.floor(Math.log10(a))));
}

export const hName = (j: number) => `h${sub(j + 1)}`;
export const xName = (i: number) => `x${sub(i + 1)}`;

/** "W₁[1,3]: petal L → h₁" */
export function edgeName(id: ParamId): string {
  const { kind, a, b } = parse(id);
  if (kind === "W1") return `W₁[${a + 1},${b + 1}]: ${SHORT[b]} → ${hName(a)}`;
  if (kind === "W2") return `W₂[${a + 1},${b + 1}]: ${hName(b)} → ${CLASSES[a]}`;
  throw new Error(`${id} is not a weight`);
}

const isEdge = (v: unknown): v is ParamId => typeof v === "string" && edgeIds().includes(v);

// ---------- the diagram ----------

export const VIEW = { w: 540, h: 368 };
const R = 25;
export const COL = { in: 150, hid: 286, out: 410 };
/** The input sliders' tracks, left of the input units. */
export const TRACK = { x0: 14, x1: 100 };
/** Side labels start this far from a unit's centre. */
const LAB_GAP = R + 12;
export const rowY = (i: number) => 76 + 79 * i;
const outY = (k: number) => 115.5 + 79 * k;
const trackY = (i: number) => rowY(i) + 12;

/** Thumb position on input i's track for a value in cm. */
export const thumbX = (i: number, cm: number): number => {
  const [lo, hi] = RANGE_CM[i];
  return TRACK.x0 + ((cm - lo) / (hi - lo)) * (TRACK.x1 - TRACK.x0);
};
/** The value in cm at a point on input i's track. */
export const cmAt = (i: number, x: number): number => {
  const [lo, hi] = RANGE_CM[i];
  return lo + ((x - TRACK.x0) / (TRACK.x1 - TRACK.x0)) * (hi - lo);
};

function edgeLine(x1: number, y1: number, x2: number, y2: number): [number, number, number, number] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const d = Math.hypot(dx, dy);
  return [x1 + (dx * R) / d, y1 + (dy * R) / d, x2 - (dx * R) / d, y2 - (dy * R) / d];
}

const pt = (v: number) => Math.round(v * 10) / 10;

function edgePts(id: ParamId): [number, number, number, number] {
  const { kind, a, b } = parse(id);
  return kind === "W1" ? edgeLine(COL.in, rowY(b), COL.hid, rowY(a)) : edgeLine(COL.hid, rowY(b), COL.out, outY(a));
}

/** Edge class and stroke width: sign of ∂L/∂w, width proportional to |∂L/∂w| over the largest on this input. */
export function edgeStyle(g: number, gmax: number): { cls: string; w: number } {
  if (g === 0) return { cls: "bk-gzero", w: 1.2 };
  return { cls: g > 0 ? "bk-gpos" : "bk-gneg", w: pt(1.4 + (gmax > 0 ? (5.6 * Math.abs(g)) / gmax : 0)) };
}

/**
 * Advance widths in em, a little above those of common sans-serif faces at
 * weight 600 (tabular digits), so the plate under a δ label covers every
 * glyph whatever the site font.
 */
const EM: Record<string, number> = { " ": 0.3, ".": 0.32, δ: 0.62, "−": 0.64, "×": 0.62 };
const SUP_EM = 0.42;
const SUPS = "⁻⁰¹²³⁴⁵⁶⁷⁸⁹";
const PLATE_PAD = 0.28;

/** Width in em of the plate under a δ label: its glyphs plus padding on each side. */
export function plateEm(text: string): number {
  let w = 0;
  for (const c of text) w += EM[c] ?? (SUPS.includes(c) ? SUP_EM : 0.62);
  return Math.round((w + 2 * PLATE_PAD) * 100) / 100;
}

/** Baseline of a δ label below its unit's centre, clear of the unit's own ring above and the next row's below. */
export const DELTA_DY = R + 19;

/** A δ label on a plate in the page colour, so no edge shows through it. */
function deltaSvg(cx: number, cy: number, value: number, on: boolean): string {
  const text = `δ ${dLabel(value)}`;
  const w = plateEm(text);
  return (
    `<g class="bk-dl${on ? " bk-factor" : ""}" transform="translate(${cx} ${cy + DELTA_DY})">` +
    `<rect class="bk-plate" x="${-w / 2}em" y="-0.8em" width="${w}em" height="0.92em" rx="0.25em"></rect>` +
    `<text class="bk-delta" x="0" y="0">${esc(text)}</text></g>`
  );
}

function nodeSvg(cx: number, cy: number, name: string, value: string, cls: string): string {
  return (
    `<g class="bk-node${cls}">` +
    (cls.includes("bk-factor") ? `<circle class="bk-ring" cx="${cx}" cy="${cy}" r="${R + 5}"></circle>` : "") +
    `<circle class="bk-disc" cx="${cx}" cy="${cy}" r="${R}"></circle>` +
    `<text class="bk-nname" x="${cx}" y="${cy - 8}">${esc(name)}</text>` +
    `<text class="bk-nval" x="${cx}" y="${cy + 11}">${esc(value)}</text>` +
    `</g>`
  );
}

/** Input i's slider: its name and value in cm, a track over the iris range, and a thumb. */
function sliderSvg(P: Params, i: number, live: boolean): string {
  const cm = toCm(P, i);
  const [lo, hi] = RANGE_CM[i];
  const x = pt(thumbX(i, cm));
  const y = trackY(i);
  const focus = live ? ` tabindex="0"` : ` aria-disabled="true"`;
  return (
    `<g class="bk-in" data-input="${i}" role="slider"${focus} aria-label="${esc(SHORT[i])}, cm" aria-valuemin="${lo}" aria-valuemax="${hi}" aria-valuenow="${cm.toFixed(1)}" aria-valuetext="${num(cm, 1)} cm">` +
    `<text class="bk-lab bk-lab-track" x="${TRACK.x0}" y="${y - 12}">${esc(SHORT[i])} <tspan class="bk-cm">${num(cm, 1)} cm</tspan></text>` +
    `<rect class="bk-track-hit" x="${TRACK.x0 - 8}" y="${y - 12}" width="${TRACK.x1 - TRACK.x0 + 16}" height="24"></rect>` +
    `<line class="bk-track" x1="${TRACK.x0}" y1="${y}" x2="${TRACK.x1}" y2="${y}"></line>` +
    `<circle class="bk-thumb" cx="${x}" cy="${y}" r="7"></circle>` +
    `</g>`
  );
}

/**
 * The whole network for one input. `sel` is the selected weight: its edge is
 * haloed, and the two numbers its derivative multiplies (the value cached at
 * its tail and the δ at its head) are ringed. `live` adds the keyboard stops
 * the script drives; the build leaves them out.
 */
export function diagram(P: Params, pass: Pass, sel: ParamId, live = false): string {
  const ids = edgeIds();
  const gmax = Math.max(0, ...ids.map((id) => Math.abs(analytic(pass, id))));
  const s = parse(sel);
  const parts: string[] = [
    `<text class="bk-head" x="${(TRACK.x0 + COL.in) / 2 + 4}" y="22">input x</text>`,
    `<text class="bk-head" x="${COL.hid}" y="22">hidden, ReLU</text>`,
    `<text class="bk-head" x="${COL.out}" y="22">softmax</text>`,
  ];
  {
    const [a, b, c, d] = edgePts(sel).map(pt);
    parts.push(`<line class="bk-halo" x1="${a}" y1="${b}" x2="${c}" y2="${d}"></line>`);
  }
  for (const id of ids) {
    const [a, b, c, d] = edgePts(id).map(pt);
    const { cls, w } = edgeStyle(analytic(pass, id), gmax);
    parts.push(`<line class="bk-e ${cls}" data-edge="${id}" x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke-width="${w}"></line>`);
  }
  // wide transparent strokes, drawn last among the lines, so an edge is easy to tap
  for (const id of ids) {
    const [a, b, c, d] = edgePts(id).map(pt);
    const g = analytic(pass, id);
    const focus = live ? ` tabindex="${id === sel ? 0 : -1}"` : "";
    parts.push(
      `<line class="bk-hit" data-param="${id}" role="button"${focus} aria-pressed="${id === sel}" aria-label="${esc(`${edgeName(id)}, ∂L/∂w ${g3(g)}`)}" x1="${a}" y1="${b}" x2="${c}" y2="${d}"><title>${esc(edgeName(id))}</title></line>`,
    );
  }
  const deltas: string[] = [];
  for (let i = 0; i < N_IN; i++) {
    parts.push(sliderSvg(P, i, live));
    const tail = s.kind === "W1" && s.b === i;
    parts.push(nodeSvg(COL.in, rowY(i), xName(i), f2(P.x[i]), tail ? " bk-factor" : ""));
  }
  for (let j = 0; j < N_HID; j++) {
    const off = pass.z1[j] <= 0;
    const tail = s.kind === "W2" && s.b === j;
    parts.push(nodeSvg(COL.hid, rowY(j), hName(j), f2(pass.a1[j]), (off ? " bk-off" : "") + (tail ? " bk-factor" : "")));
    deltas.push(deltaSvg(COL.hid, rowY(j), pass.d1[j], s.kind === "W1" && s.a === j));
  }
  for (let k = 0; k < N_OUT; k++) {
    parts.push(nodeSvg(COL.out, outY(k), "logit", f2(pass.z2[k]), ""));
    deltas.push(deltaSvg(COL.out, outY(k), pass.d2[k], s.kind === "W2" && s.a === k));
    const target = k === P.y ? " bk-target" : "";
    parts.push(`<text class="bk-lab bk-lab-out${target}" x="${COL.out + LAB_GAP}" y="${outY(k) - 3}">${esc(CLASSES[k])}</text>`);
    parts.push(`<text class="bk-lab bk-lab-p" x="${COL.out + LAB_GAP}" y="${outY(k) + 15}">ŷ ${f2(pass.p[k])}</text>`);
  }
  return parts.join("") + deltas.join("");
}

// ---------- the text ----------

const list = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);

/** One sentence on the loss, and one on the inactive units, whose weights in and out get no gradient. */
export function summary(P: Params, pass: Pass): string {
  const off = pass.z1.map((z, j) => (z <= 0 ? j : -1)).filter((j) => j >= 0);
  const first = `Target ${CLASSES[P.y]}, ŷ = ${pShown(pass.p[P.y])}, loss −log ŷ = ${g3(pass.L)}.`;
  if (off.length === 0) return `${first} Every hidden unit is active.`;
  const names = list(off.map(hName));
  const zs = list(off.map((j) => f2(pass.z1[j])));
  return off.length === 1
    ? `${first} ${names} is inactive (z = ${zs}): δ = 0 for the weights into it and a = 0 for those out of it, so none of them gets a gradient.`
    : `${first} ${names} are inactive (z = ${zs}): δ = 0 for the weights into them and a = 0 for those out of them, so none of them gets a gradient.`;
}

const span = (cls: string, text: string) => `<span class="${cls}">${esc(text)}</span>`;

/** The selected weight's derivative as the product of its two factors, how the head's δ arose, and a central difference. */
function checkLines(P: Params, pass: Pass, id: ParamId): string[] {
  const { kind, a, b } = parse(id);
  const g = analytic(pass, id);
  const n = central(P, id);
  const lines = [`<strong>${esc(edgeName(id))}</strong>, w = ${num(getParam(P, id), 3)}`];
  if (kind === "W1") {
    lines.push(
      `∂L/∂w = δ(${hName(a)}) × ${xName(b)} = ${span("bk-k-head", g3(pass.d1[a]))} × ${span("bk-k-tail", f3(P.x[b]))} = ${g3(g)}`,
      pass.z1[a] > 0
        ? `δ(${hName(a)}) = (W₂ᵀδ₂)${sub(a + 1)} × ReLU′(z) = ${g3(pass.da1[a])} × 1, since z = ${f2(pass.z1[a])} &gt; 0`
        : `δ(${hName(a)}) = (W₂ᵀδ₂)${sub(a + 1)} × ReLU′(z) = ${g3(pass.da1[a])} × 0 = 0, since z = ${f2(pass.z1[a])} ≤ 0`,
    );
  } else {
    const y = a === P.y ? 1 : 0;
    lines.push(
      `∂L/∂w = δ(${CLASSES[a]}) × a(${hName(b)}) = ${span("bk-k-head", g3(pass.d2[a]))} × ${span("bk-k-tail", f3(pass.a1[b]))} = ${g3(g)}`,
      `δ(${CLASSES[a]}) = ŷ − y = ${y ? pShown(pass.p[a]) : g3(pass.p[a])} − ${y} = ${g3(pass.d2[a])}`,
    );
  }
  lines.push(`Central difference (two more forward passes, h = 10⁻⁵): ${g3(n)}, relative error ${sci(relErr(g, n))}`);
  return lines;
}

/**
 * The widest each line can get, stacked invisibly with the real lines so the
 * panel keeps one height for every edge and input, also when a line wraps at
 * phone width.
 */
const WIDE = "−8.88 × 10⁻⁵";
const CHECK_LONGEST = [
  `<strong>W₂[3,4]: h₄ → versicolor</strong>, w = −2.888`,
  `∂L/∂w = δ(versicolor) × a(h₄) = ${WIDE} × 18.888 = ${WIDE}`,
  `δ(h₄) = (W₂ᵀδ₂)₄ × ReLU′(z) = ${WIDE} × 0 = 0, since z = −18.88 ≤ 0`,
  `Central difference (two more forward passes, h = 10⁻⁵): ${WIDE}, relative error 8.8 × 10⁻¹⁰`,
];

export function check(P: Params, pass: Pass, id: ParamId): string {
  const p = (xs: string[]) => xs.map((l) => `<p>${l}</p>`).join("");
  return `<div class="bk-cshow">${p(checkLines(P, pass, id))}</div><div class="bk-cghost" aria-hidden="true">${p(CHECK_LONGEST)}</div>`;
}

// ---------- the figure ----------

export const flowerLabel = (f: number): string => {
  const fl = FLOWERS[f];
  return `${CLASSES[fl.species]}, ${fl.cm.map((v) => v.toFixed(1)).join(" / ")} cm`;
};

export const startFlower = (v: unknown): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n < FLOWERS.length ? n : 0;
};
/** A weight named by the note, or else the edge with the largest |∂L/∂w| for the starting flower. */
export const startEdge = (v: unknown, pass: Pass): ParamId => (isEdge(v) ? v : steepest(pass));

const LEGEND = [
  `<div class="bk-legend" aria-hidden="true">`,
  `<span><svg viewBox="0 0 26 10"><line class="bk-e bk-gpos" x1="1" y1="5" x2="25" y2="5" stroke-width="4"></line></svg>∂L/∂w &gt; 0</span>`,
  `<span><svg viewBox="0 0 26 10"><line class="bk-e bk-gneg" x1="1" y1="5" x2="25" y2="5" stroke-width="4"></line></svg>∂L/∂w &lt; 0</span>`,
  `<span><svg viewBox="0 0 26 10"><line class="bk-e bk-gzero" x1="1" y1="5" x2="25" y2="5" stroke-width="1.2"></line></svg>∂L/∂w = 0</span>`,
  `<span><svg viewBox="0 0 16 16"><circle class="bk-swatch-off" cx="8" cy="8" r="6.5"></circle></svg>inactive ReLU</span>`,
  `<span><svg viewBox="0 0 26 10"><line class="bk-halo" x1="4" y1="5" x2="22" y2="5"></line></svg>selected weight</span>`,
  `<span><svg viewBox="0 0 16 16"><circle class="bk-ring" cx="8" cy="8" r="5"></circle></svg>its two factors</span>`,
  `</div>`,
].join("");

export function render(props: Props): string {
  const f = startFlower(props.flower);
  const P = trained(f);
  const pass = compute(P);
  const sel = startEdge(props.param, pass);
  return [
    `<figure class="bk" data-flower="${f}" data-param="${sel}">`,
    `<div class="bk-bar">`,
    `<label class="bk-pick"><span>Test flower</span><select name="flower" disabled>${FLOWERS.map((_, i) => `<option value="${i}"${i === f ? " selected" : ""}>${esc(flowerLabel(i))}</option>`).join("")}</select></label>`,
    `<button type="button" name="restore" disabled>Restore its measurements</button>`,
    `</div>`,
    `<p class="bk-summary" data-part="summary">${esc(summary(P, pass))}</p>`,
    `<svg class="bk-svg" viewBox="0 0 ${VIEW.w} ${VIEW.h}" role="group" aria-label="A network with ${N_IN} inputs, ${N_HID} ReLU hidden units and ${N_OUT} softmax outputs. Each edge is a weight, drawn by the sign and size of ∂L/∂w; δ under a unit is ∂L/∂z for that unit." data-part="svg">${diagram(P, pass, sel)}</svg>`,
    LEGEND,
    `<div class="bk-check" data-part="check" aria-live="polite">${check(P, pass, sel)}</div>`,
    `<figcaption>Computed in your browser in float64 with the weights of a 4-4-3 ReLU network trained with the note's NumPy code on 112 iris flowers (seed 0, 38 of 38 test flowers correct); the six flowers are from its test split, and the target species is in bold. Edge width grows with |∂L/∂w|, scaled to the largest on the current input. Select an edge to see the two numbers its derivative multiplies; drag an input's measurement within the range of the iris data and every derivative is recomputed.</figcaption>`,
    `</figure>`,
  ].join("");
}

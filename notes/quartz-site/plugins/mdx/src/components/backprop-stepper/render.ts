// Markup for the backpropagation stepper. The build renders step 0 for the
// first flower with the trained weights, so the page shows the finished
// layout before any script runs; the client redraws the same parts with these
// functions after every step or edit.

import { esc, num } from "../../shared/format";
import {
  CLASSES,
  FEATURES,
  FLOWERS,
  LAST,
  MU,
  N_HID,
  N_IN,
  N_OUT,
  SD,
  SHORT,
  analytic,
  central,
  compute,
  getParam,
  gradKnown,
  isParam,
  paramIds,
  parse,
  relErr,
  shownAt,
  stepFor,
  trained,
  type Params,
  type ParamId,
  type Pass,
  type Shown,
} from "./model";

export interface Props {
  flower?: unknown;
  param?: unknown;
}

export const DEFAULT_PARAM = "W1:0:2";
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
  // g3 shows the gap to three significant figures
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

export function paramName(id: ParamId): string {
  const { kind, a, b } = parse(id);
  if (kind === "x") return `${xName(a)} (${FEATURES[a]})`;
  if (kind === "W1") return `W₁[${a + 1},${b + 1}]: ${SHORT[b]} → ${hName(a)}`;
  if (kind === "b1") return `b₁[${a + 1}]: bias of ${hName(a)}`;
  if (kind === "W2") return `W₂[${a + 1},${b + 1}]: ${hName(b)} → ${CLASSES[a]}`;
  return `b₂[${a + 1}]: bias of ${CLASSES[a]}`;
}

const shortName = (id: ParamId): string => paramName(id).split(/[: (]/)[0];
const toCm = (P: Params, i: number) => P.x[i] * SD[i] + MU[i];

// ---------- the diagram ----------

export const VIEW = { w: 500, h: 362 };
const R = 25;
const COL = { in: 104, hid: 250, out: 378 };
/** Side labels start this far from a unit's centre: past the selection ring (r = R + 5, 6 wide) with a gap. */
const LAB_GAP = R + 14;
const rowY = (i: number) => 72 + 79 * i;
const outY = (k: number) => 111.5 + 79 * k;

function edgeLine(x1: number, y1: number, x2: number, y2: number): [number, number, number, number] {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const d = Math.hypot(dx, dy);
  return [x1 + (dx * R) / d, y1 + (dy * R) / d, x2 - (dx * R) / d, y2 - (dy * R) / d];
}

interface Edge {
  id: ParamId;
  pts: [number, number, number, number];
  /** forward step that reads it, backward step that writes its gradient */
  fwd: boolean;
  known: boolean;
  g: number;
}

function edges(pass: Pass, sh: Shown): Edge[] {
  const out: Edge[] = [];
  const s = sh.step;
  for (let j = 0; j < N_HID; j++) {
    for (let i = 0; i < N_IN; i++) {
      out.push({
        id: `W1:${j}:${i}`,
        pts: edgeLine(COL.in, rowY(i), COL.hid, rowY(j)),
        fwd: s.kind === "hid" && s.j === j,
        known: sh.dhid[j],
        g: pass.gW1[j][i],
      });
    }
  }
  for (let k = 0; k < N_OUT; k++) {
    for (let j = 0; j < N_HID; j++) {
      out.push({
        id: `W2:${k}:${j}`,
        pts: edgeLine(COL.hid, rowY(j), COL.out, outY(k)),
        fwd: s.kind === "out" && s.k === k,
        known: sh.dout[k],
        g: pass.gW2[k][j],
      });
    }
  }
  return out;
}

const pt = (v: number) => Math.round(v * 10) / 10;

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

/** Baseline of a δ label below its unit's centre: clear of the unit's own selection ring above and the next row's below. */
export const DELTA_DY = R + 19;

/**
 * δ labels go in one layer drawn after every edge and unit. Each sits on a
 * rounded plate in the page colour, sized in em so it follows the label's
 * font size at every width, so no edge shows between or inside the glyphs.
 */
function deltaSvg(cx: number, cy: number, delta: string | null, param: string): string {
  if (delta === null) return "";
  const text = `δ ${delta}`;
  const w = plateEm(text);
  return (
    `<g class="bk-dl" data-param="${param}" transform="translate(${cx} ${cy + DELTA_DY})">` +
    `<rect class="bk-plate" x="${-w / 2}em" y="-0.8em" width="${w}em" height="0.92em" rx="0.25em"></rect>` +
    `<text class="bk-delta" x="0" y="0">${esc(text)}</text></g>`
  );
}

function nodeSvg(cx: number, cy: number, name: string, value: string, cls: string, param: string): string {
  return (
    `<g class="bk-node${cls}" data-param="${param}">` +
    (cls.includes("bk-sel") ? `<circle class="bk-ring" cx="${cx}" cy="${cy}" r="${R + 5}"></circle>` : "") +
    `<circle class="bk-disc" cx="${cx}" cy="${cy}" r="${R}"></circle>` +
    `<text class="bk-nname" x="${cx}" y="${cy - 8}">${esc(name)}</text>` +
    `<text class="bk-nval" x="${cx}" y="${cy + 11}">${esc(value)}</text>` +
    `</g>`
  );
}

export function diagram(P: Params, pass: Pass, sh: Shown, sel: ParamId): string {
  const es = edges(pass, sh);
  const gmax = Math.max(0, ...es.map((e) => Math.abs(e.g)));
  const parts: string[] = [];
  parts.push(
    `<text class="bk-head" x="${COL.in}" y="22">input x</text>`,
    `<text class="bk-head" x="${COL.hid}" y="22">hidden, ReLU</text>`,
    `<text class="bk-head" x="${COL.out}" y="22">softmax</text>`,
  );
  const selEdge = es.find((e) => e.id === sel);
  if (selEdge) {
    const [a, b, c, d] = selEdge.pts.map(pt);
    parts.push(`<line class="bk-halo" x1="${a}" y1="${b}" x2="${c}" y2="${d}"></line>`);
  }
  for (const e of es) {
    const [a, b, c, d] = e.pts.map(pt);
    let cls = "bk-idle";
    let w = 1.2;
    if (e.known) {
      if (e.g === 0) cls = "bk-gzero";
      else {
        cls = e.g > 0 ? "bk-gpos" : "bk-gneg";
        w = 1.4 + (gmax > 0 ? (5.6 * Math.abs(e.g)) / gmax : 0);
      }
    }
    if (e.fwd) cls += " bk-fwd";
    parts.push(`<line class="bk-e ${cls}" x1="${a}" y1="${b}" x2="${c}" y2="${d}" stroke-width="${pt(e.fwd && !e.known ? 2.6 : w)}"></line>`);
  }
  // wide transparent strokes, drawn last among the lines, so an edge is easy to tap
  for (const e of es) {
    const [a, b, c, d] = e.pts.map(pt);
    parts.push(`<line class="bk-hit" data-param="${e.id}" x1="${a}" y1="${b}" x2="${c}" y2="${d}"><title>${esc(paramName(e.id))}</title></line>`);
  }
  const s = sh.step;
  const deltas: string[] = [];
  const selKind = parse(sel).kind;
  const selA = parse(sel).a;
  for (let i = 0; i < N_IN; i++) {
    const cls = (s.kind === "dx" ? " bk-active" : "") + (selKind === "x" && selA === i ? " bk-sel" : "");
    parts.push(nodeSvg(COL.in, rowY(i), xName(i), f2(P.x[i]), cls, `x:${i}`));
    deltas.push(deltaSvg(COL.in, rowY(i), sh.dx ? dLabel(pass.gx[i]) : null, `x:${i}`));
    parts.push(`<text class="bk-lab bk-lab-in" x="${COL.in - LAB_GAP}" y="${rowY(i) + 5}">${esc(SHORT[i])}</text>`);
  }
  for (let j = 0; j < N_HID; j++) {
    const known = sh.hid[j];
    const off = known && pass.z1[j] <= 0;
    const active = (s.kind === "hid" || s.kind === "dhid") && s.j === j;
    const cls = (off ? " bk-off" : "") + (active ? " bk-active" : "") + (selKind === "b1" && selA === j ? " bk-sel" : "");
    parts.push(nodeSvg(COL.hid, rowY(j), hName(j), known ? f2(pass.a1[j]) : "", cls, `b1:${j}`));
    deltas.push(deltaSvg(COL.hid, rowY(j), sh.dhid[j] ? dLabel(pass.d1[j]) : null, `b1:${j}`));
  }
  for (let k = 0; k < N_OUT; k++) {
    const active = (s.kind === "out" || s.kind === "dout") && s.k === k;
    const cls = (active ? " bk-active" : "") + (selKind === "b2" && selA === k ? " bk-sel" : "");
    parts.push(nodeSvg(COL.out, outY(k), "logit", sh.out[k] ? f2(pass.z2[k]) : "", cls, `b2:${k}`));
    deltas.push(deltaSvg(COL.out, outY(k), sh.dout[k] ? dLabel(pass.d2[k]) : null, `b2:${k}`));
    const target = k === P.y ? " bk-target" : "";
    parts.push(`<text class="bk-lab bk-lab-out${target}" x="${COL.out + LAB_GAP}" y="${outY(k) - 3}">${esc(CLASSES[k])}</text>`);
    if (sh.loss) parts.push(`<text class="bk-lab bk-lab-p" x="${COL.out + LAB_GAP}" y="${outY(k) + 15}">ŷ ${f2(pass.p[k])}</text>`);
  }
  return parts.join("") + deltas.join("");
}

// ---------- the step text ----------

const dot = (row: number[], v: number[]) => row.reduce((s, w, i) => s + w * v[i], 0);

export function headline(P: Params, pass: Pass, sh: Shown): string {
  const s = sh.step;
  const sp = CLASSES[P.y];
  switch (s.kind) {
    case "start":
      return `The input is a ${sp} flower, its four measurements standardized with the training split's mean and standard deviation. The forward pass computes each unit from the values on its incoming edges and caches them for the backward pass.`;
    case "hid": {
      const z = pass.z1[s.j];
      const h = hName(s.j);
      return z > 0
        ? `${h}: z = W₁[${s.j + 1},:]·x + b₁[${s.j + 1}] = ${f2(z)} > 0, so ReLU passes it through and a = ${f2(z)}.`
        : `${h}: z = W₁[${s.j + 1},:]·x + b₁[${s.j + 1}] = ${f2(z)} ≤ 0, so ReLU outputs a = 0 and ${h} is inactive for this input.`;
    }
    case "out":
      return `Logit for ${CLASSES[s.k]}: z = W₂[${s.k + 1},:]·a + b₂[${s.k + 1}] = ${f2(pass.z2[s.k])}, a weighted sum of the cached hidden activations.`;
    case "loss":
      return `Softmax turns the logits into ŷ = (${pass.p.map(f2).join(", ")}). The target is ${sp}, so L = −log ŷ = −log ${pShown(pass.p[P.y])} = ${g3(pass.L)}. The forward pass is complete.`;
    case "dout": {
      const y = s.k === P.y ? 1 : 0;
      return `δ(${CLASSES[s.k]}) = ŷ − y = ${y ? pShown(pass.p[s.k]) : g3(pass.p[s.k])} − ${y} = ${g3(pass.d2[s.k])}. Each weight into this unit gets ∂L/∂W₂[${s.k + 1},j] = δ · aⱼ, the upstream gradient times the activation cached on the forward pass.`;
    }
    case "dhid": {
      const h = hName(s.j);
      const z = pass.z1[s.j];
      return z > 0
        ? `δ(${h}) = Σₖ W₂[k,${s.j + 1}] δₖ × ReLU′(z) = ${g3(pass.da1[s.j])} × 1 = ${g3(pass.d1[s.j])}. Each weight into ${h} gets δ · xᵢ.`
        : `${h} was inactive (z = ${f2(z)}), so ReLU′(z) = 0 and δ(${h}) = 0, although Σₖ W₂[k,${s.j + 1}] δₖ = ${g3(pass.da1[s.j])}. No gradient reaches the weights into ${h}.`;
    }
    case "dx":
      return `∂L/∂x = W₁ᵀδ₁ = (${pass.gx.map(g3).join(", ")}). A training step does not use it; a layer below x would receive it as its upstream gradient. One backward pass has produced all 35 parameter derivatives.`;
  }
}

let trainedText: string[][] | null = null;

/**
 * Every step's text, stacked invisibly in one grid cell, so the box keeps the
 * height of the longest. For each step it holds the longest of that step's
 * text for the current values and for every flower with the trained weights,
 * so the box also keeps its height when the flower changes.
 */
export function sizer(P: Params, pass: Pass): string {
  trainedText ??= FLOWERS.map((_, f) => {
    const Q = trained(f);
    const qp = compute(Q);
    return Array.from({ length: LAST + 1 }, (_, k) => headline(Q, qp, shownAt(k)));
  });
  const all = trainedText;
  return Array.from({ length: LAST + 1 }, (_, k) => {
    let text = headline(P, pass, shownAt(k));
    for (const t of all) if (t[k].length > text.length) text = t[k];
    return `<p>${esc(text)}</p>`;
  }).join("");
}

export const progress = (sh: Shown): string =>
  sh.k === 0 ? `Step 0 of ${LAST}` : `Step ${sh.k} of ${LAST}, ${sh.k <= 8 ? "forward" : "backward"}`;

// ---------- the check panel ----------

function formula(P: Params, pass: Pass, id: ParamId): string {
  const { kind, a, b } = parse(id);
  const g = analytic(pass, id);
  if (kind === "W1") return `δ(${hName(a)}) · ${xName(b)} = ${g3(pass.d1[a])} × ${f3(P.x[b])} = ${g3(g)}`;
  if (kind === "b1") return `δ(${hName(a)}) = ${g3(g)}`;
  if (kind === "W2") return `δ(${CLASSES[a]}) · a(${hName(b)}) = ${g3(pass.d2[a])} × ${f3(pass.a1[b])} = ${g3(g)}`;
  if (kind === "b2") return `δ(${CLASSES[a]}) = ${g3(g)}`;
  return `Σⱼ W₁[j,${a + 1}] δ(hⱼ) = ${g3(g)}`;
}

function checkLines(P: Params, pass: Pass, id: ParamId, known: boolean, n: number): string {
  const name = esc(shortName(id));
  const cm = parse(id).kind === "x" ? ` (${num(toCm(P, parse(id).a), 2)} cm)` : "";
  return [
    `<p><strong>${name}</strong> = ${num(getParam(P, id), 3)}${cm}</p>`,
    known
      ? `<p>Backpropagation: ∂L/∂${name} = ${esc(formula(P, pass, id))}</p>`
      : `<p>Backpropagation reaches ∂L/∂${name} at step ${stepFor(id)}.</p>`,
    `<p>Central difference (two more forward passes, h = 10⁻⁵): ${g3(n)}${known ? `, relative error ${sci(relErr(analytic(pass, id), n))}` : ""}</p>`,
  ].join("");
}

/**
 * The selected parameter, its backpropagated derivative once the stepper has
 * reached it, and a central difference. The other variant sits invisibly in
 * the same grid cell, so the panel does not change height as the stepper
 * reaches the parameter.
 */
export function check(P: Params, pass: Pass, sh: Shown, id: ParamId): string {
  const n = central(P, id);
  const known = gradKnown(sh, id);
  return (
    `<div class="bk-cshow">${checkLines(P, pass, id, known, n)}</div>` +
    `<div class="bk-cghost" aria-hidden="true">${checkLines(P, pass, id, !known, n)}</div>` +
    `<div class="bk-cghost" aria-hidden="true">${CHECK_LONGEST}</div>`
  );
}

/**
 * The longest each line of the panel can get: the longest names, every number
 * in its widest format (scientific, or three decimals of a value near the
 * slider's ends). Stacked invisibly with the real lines, it keeps the panel at
 * one height for every parameter, flower and edit, also when a line wraps at
 * phone width.
 */
const WIDE = "−8.88 × 10⁻⁵";
const CHECK_LONGEST = [
  `<p><strong>W₂[3,4]</strong> = −2.888 (10.88 cm)</p>`,
  `<p>Backpropagation: ∂L/∂W₂[3,4] = δ(${CLASSES[1]}) · a(h₄) = ${WIDE} × 38.888 = ${WIDE}</p>`,
  `<p>Central difference (two more forward passes, h = 10⁻⁵): ${WIDE}, relative error 8.8 × 10⁻¹⁰</p>`,
].join("");

// ---------- controls ----------

/** Every parameter and standardized input moves within ±3, which holds all the trained values. */
export const RANGE = { min: -3, max: 3 };

function options(sel: ParamId): string {
  const groups: [string, (id: string) => boolean][] = [
    ["Inputs (standardized)", (id) => id.startsWith("x:")],
    ["Layer 1", (id) => id.startsWith("W1:") || id.startsWith("b1:")],
    ["Layer 2", (id) => id.startsWith("W2:") || id.startsWith("b2:")],
  ];
  return groups
    .map(
      ([label, f]) =>
        `<optgroup label="${label}">${paramIds()
          .filter(f)
          .map((id) => `<option value="${id}"${id === sel ? " selected" : ""}>${esc(paramName(id))}</option>`)
          .join("")}</optgroup>`,
    )
    .join("");
}

export const flowerLabel = (f: number): string => {
  const fl = FLOWERS[f];
  return `${CLASSES[fl.species]}, ${fl.cm.map((v) => v.toFixed(1)).join(" / ")} cm`;
};

export const startFlower = (v: unknown): number => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n < FLOWERS.length ? n : 0;
};
export const startParam = (v: unknown): ParamId => (typeof v === "string" && isParam(v) ? v : DEFAULT_PARAM);

export function render(props: Props): string {
  const f = startFlower(props.flower);
  const sel = startParam(props.param);
  const P = trained(f);
  const pass = compute(P);
  const sh = shownAt(0);
  const v = getParam(P, sel);
  const { min, max } = RANGE;
  return [
    `<figure class="bk" data-flower="${f}" data-param="${sel}">`,
    `<div class="bk-bar">`,
    `<label class="bk-pick"><span>Flower</span><select name="flower" disabled>${FLOWERS.map((_, i) => `<option value="${i}"${i === f ? " selected" : ""}>${esc(flowerLabel(i))}</option>`).join("")}</select></label>`,
    `<div class="bk-steps" role="group" aria-label="Step through the forward and backward pass">`,
    `<button type="button" name="reset" disabled>Reset</button><button type="button" name="back" disabled>Back</button><button type="button" name="step" class="bk-primary" disabled>Step</button><button type="button" name="end" disabled>To end</button>`,
    `</div>`,
    `<span class="bk-progress" data-part="progress">${esc(progress(sh))}</span>`,
    `</div>`,
    `<div class="bk-headline"><p data-part="headline" aria-live="polite">${esc(headline(P, pass, sh))}</p><div class="bk-sizer" data-part="sizer" aria-hidden="true">${sizer(P, pass)}</div></div>`,
    `<svg class="bk-svg" viewBox="0 0 ${VIEW.w} ${VIEW.h}" role="img" aria-label="A network with ${N_IN} inputs, ${N_HID} ReLU hidden units and ${N_OUT} softmax outputs. Each unit shows its name and value; δ below a unit is ∂L/∂z for that unit, or ∂L/∂x for an input." data-part="svg">${diagram(P, pass, sh, sel)}</svg>`,
    `<div class="bk-legend" aria-hidden="true">`,
    `<span><svg viewBox="0 0 26 10"><line class="bk-e bk-idle bk-fwd" x1="1" y1="5" x2="25" y2="5" stroke-width="2.6"></line></svg>read by this step</span>`,
    `<span><svg viewBox="0 0 26 10"><line class="bk-e bk-gpos" x1="1" y1="5" x2="25" y2="5" stroke-width="4"></line></svg>∂L/∂w &gt; 0</span>`,
    `<span><svg viewBox="0 0 26 10"><line class="bk-e bk-gneg" x1="1" y1="5" x2="25" y2="5" stroke-width="4"></line></svg>∂L/∂w &lt; 0</span>`,
    `<span><svg viewBox="0 0 26 10"><line class="bk-e bk-gzero" x1="1" y1="5" x2="25" y2="5" stroke-width="1.2"></line></svg>∂L/∂w = 0</span>`,
    `<span><svg viewBox="0 0 16 16"><circle class="bk-swatch-off" cx="8" cy="8" r="6.5"></circle></svg>inactive ReLU</span>`,
    `<span><svg viewBox="0 0 26 10"><line class="bk-halo" x1="4" y1="5" x2="22" y2="5"></line></svg>selected</span>`,
    `</div>`,
    `<div class="bk-edit">`,
    `<label class="bk-pick bk-param"><span>Parameter</span><select name="param" disabled>${options(sel)}</select></label>`,
    `<label class="bk-slider"><span>Value <output name="pval">${num(v, 2)}</output></span><input type="range" name="pval" min="${min}" max="${max}" step="0.01" value="${v.toFixed(2)}" aria-valuetext="${num(v, 2)}" disabled></label>`,
    `<button type="button" name="restore" disabled>Restore trained values</button>`,
    `</div>`,
    `<div class="bk-check" data-part="check" aria-live="polite">${check(P, pass, sh, sel)}</div>`,
    `<figcaption>Computed in your browser in float64. The weights are those of a 4-4-3 ReLU network trained with the note's NumPy code on 112 iris flowers (seed 0, 38 of 38 test flowers correct); the six flowers are from its test split, and the target species is in bold. Edge width grows with |∂L/∂w|, scaled to the largest on the current input. Tap an edge or a unit, or use the list, to select a weight, bias or input; the slider changes it and every value is recomputed.</figcaption>`,
    `</figure>`,
  ].join("");
}

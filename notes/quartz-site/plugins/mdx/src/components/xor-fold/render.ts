// Markup for the XOR fold figure: the input square with the two hidden units'
// lines and their handles, and hidden space with the four inputs after ReLU
// and the output line a linear program finds. The build draws the Goodfellow
// weights with the controls disabled; the client redraws the two panels and
// the table from these functions while a line is dragged.

import { esc, num } from "../../shared/format";
import { mulberry32 } from "../../shared/random";
import { analyze, GOODFELLOW, INPUTS, separableShare, XOR, type Separation, type Unit } from "./model";

/** A unit as the reader handles it: a point on its line and its weight vector. */
export interface Handle {
  p: [number, number];
  w: [number, number];
}

export const toUnit = (h: Handle): Unit => ({ w: [h.w[0], h.w[1]], b: -(h.w[0] * h.p[0] + h.w[1] * h.p[1]) });

/** The handle for a unit: its line's closest point to the square's centre. */
export function fromUnit(u: Unit): Handle {
  const n2 = u.w[0] ** 2 + u.w[1] ** 2;
  const f = (u.w[0] * 0.5 + u.w[1] * 0.5 + u.b) / n2;
  return { p: [0.5 - f * u.w[0], 0.5 - f * u.w[1]], w: [u.w[0], u.w[1]] };
}

export const initialHandles = (): [Handle, Handle] => [fromUnit(GOODFELLOW[0]), fromUnit(GOODFELLOW[1])];

// ---- Geometry. Both panels are 300 units square.

export const S = 300;
export const PAD = 26;
export const IN = { lo: -0.75, hi: 1.75 };
/** Length in input units of the direction arrow per unit of |w|. */
export const ARROW = 0.3;
const inX = (x: number) => PAD + ((x - IN.lo) / (IN.hi - IN.lo)) * (S - 2 * PAD);
const inY = (y: number) => S - PAD - ((y - IN.lo) / (IN.hi - IN.lo)) * (S - 2 * PAD);
export const fromPx = (px: number, py: number): [number, number] => [
  IN.lo + ((px - PAD) / (S - 2 * PAD)) * (IN.hi - IN.lo),
  IN.lo + ((S - PAD - py) / (S - 2 * PAD)) * (IN.hi - IN.lo),
];

type Poly = Array<[number, number]>;

function clip(poly: Poly, a: number, b: number, c: number): Poly {
  const out: Poly = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    const fp = a * p[0] + b * p[1] + c;
    const fq = a * q[0] + b * q[1] + c;
    if (fp >= 0) out.push(p);
    if ((fp >= 0) !== (fq >= 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return out;
}

const box = (lo: number, hi: number): Poly => [
  [lo, lo],
  [hi, lo],
  [hi, hi],
  [lo, hi],
];

/** The part of the line a x + b y + c = 0 inside the square [lo, hi]^2. */
function segment(a: number, b: number, c: number, lo: number, hi: number): Poly {
  const pts: Poly = [];
  const sq = box(lo, hi);
  for (let i = 0; i < 4; i++) {
    const p = sq[i];
    const q = sq[(i + 1) % 4];
    const fp = a * p[0] + b * p[1] + c;
    const fq = a * q[0] + b * q[1] + c;
    if (fp === 0) pts.push(p);
    else if ((fp > 0) !== (fq > 0) && fq !== 0) {
      const t = fp / (fp - fq);
      pts.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
  }
  return pts.slice(0, 2);
}

const pathOf = (poly: Poly, fx: (x: number) => number, fy: (y: number) => number) =>
  poly.map(([x, y], i) => `${i ? "L" : "M"}${fx(x).toFixed(1)} ${fy(y).toFixed(1)}`).join("") + "Z";

/** Class 1 inputs are orange circles, class 0 blue squares. */
function mark(t: number, x: number, y: number, r: number, cls = ""): string {
  if (t === 1) return `<circle class="xor-fold-pt xor-fold-t1 ${cls}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}"/>`;
  const d = r * 0.9;
  return `<rect class="xor-fold-pt xor-fold-t0 ${cls}" x="${(x - d).toFixed(1)}" y="${(y - d).toFixed(1)}" width="${2 * d}" height="${2 * d}"/>`;
}

const xs = (x: [number, number]) => `(${x[0]}, ${x[1]})`;

export function inputPanel(hs: [Handle, Handle], focus: string | null = null): string {
  const parts: string[] = [];
  parts.push(`<rect class="xor-fold-frame" x="${PAD}" y="${PAD}" width="${S - 2 * PAD}" height="${S - 2 * PAD}"/>`);
  for (const v of [0, 1]) {
    parts.push(
      `<line class="xor-fold-grid" x1="${inX(v)}" x2="${inX(v)}" y1="${PAD}" y2="${S - PAD}"/>`,
      `<line class="xor-fold-grid" y1="${inY(v)}" y2="${inY(v)}" x1="${PAD}" x2="${S - PAD}"/>`,
      `<text class="xor-fold-tick" x="${inX(v)}" y="${S - PAD + 15}" text-anchor="middle">${v}</text>`,
      `<text class="xor-fold-tick" x="${PAD - 6}" y="${inY(v) + 4}" text-anchor="end">${v}</text>`,
    );
  }
  parts.push(`<text class="xor-fold-axis" x="${S - PAD}" y="${S - 6}" text-anchor="end">x₁</text>`, `<text class="xor-fold-axis" x="6" y="${PAD + 4}">x₂</text>`);
  hs.forEach((h, k) => {
    const u = toUnit(h);
    const zero = clip(box(IN.lo, IN.hi), -u.w[0], -u.w[1], -u.b);
    if (zero.length >= 3) parts.push(`<path class="xor-fold-zero xor-fold-u${k}" d="${pathOf(zero, inX, inY)}"/>`);
  });
  hs.forEach((h, k) => {
    const u = toUnit(h);
    const seg = segment(u.w[0], u.w[1], u.b, IN.lo, IN.hi);
    if (seg.length === 2)
      parts.push(`<line class="xor-fold-line xor-fold-u${k}" x1="${inX(seg[0][0]).toFixed(1)}" y1="${inY(seg[0][1]).toFixed(1)}" x2="${inX(seg[1][0]).toFixed(1)}" y2="${inY(seg[1][1]).toFixed(1)}"/>`);
  });
  INPUTS.forEach((x, i) => parts.push(mark(XOR[i], inX(x[0]), inY(x[1]), 7)));
  hs.forEach((h, k) => {
    const q: [number, number] = [h.p[0] + ARROW * h.w[0], h.p[1] + ARROW * h.w[1]];
    const [px, py, qx, qy] = [inX(h.p[0]), inY(h.p[1]), inX(q[0]), inY(q[1])];
    const ang = (Math.atan2(qy - py, qx - px) * 180) / Math.PI;
    const n = k + 1;
    parts.push(
      `<line class="xor-fold-arrow xor-fold-u${k}" x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${qx.toFixed(1)}" y2="${qy.toFixed(1)}"/>`,
      `<g class="xor-fold-handle xor-fold-u${k}${focus === `${k}p` ? " xor-fold-on" : ""}" data-h="${k}p" tabindex="0" role="button" aria-label="Unit ${n} line position: drag, or arrow keys to move the line">` +
        `<circle class="xor-fold-hit" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="16"/><circle class="xor-fold-knob" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="7.5"/>` +
        `<text class="xor-fold-knum" x="${px.toFixed(1)}" y="${(py + 3.8).toFixed(1)}" text-anchor="middle">${n}</text></g>`,
      `<g class="xor-fold-handle xor-fold-u${k}${focus === `${k}q` ? " xor-fold-on" : ""}" data-h="${k}q" tabindex="0" role="button" aria-label="Unit ${n} weight direction: drag, or arrow keys to turn (left, right) and scale (up, down)">` +
        `<circle class="xor-fold-hit" cx="${qx.toFixed(1)}" cy="${qy.toFixed(1)}" r="16"/>` +
        `<path class="xor-fold-tip" d="M0 -6L11 0L0 6Z" transform="translate(${qx.toFixed(1)} ${qy.toFixed(1)}) rotate(${ang.toFixed(1)})"/></g>`,
    );
  });
  return `<svg class="xor-fold-svg" viewBox="0 0 ${S} ${S}" role="group" aria-label="Input square with the two hidden units' lines; each unit is zero on its shaded side">${parts.join("")}</svg>`;
}

export function hiddenRange(H: Array<[number, number]>): number {
  const m = Math.max(2, ...H.flat());
  return Math.ceil((m * 1.12) / 0.5) * 0.5;
}

export function hiddenPanel(hs: [Handle, Handle], a = analyze([toUnit(hs[0]), toUnit(hs[1])])): string {
  const { H, sep } = a;
  const hi = hiddenRange(H);
  const lo = -0.12 * hi;
  const hx = (x: number) => PAD + ((x - lo) / (hi - lo)) * (S - 2 * PAD);
  const hy = (y: number) => S - PAD - ((y - lo) / (hi - lo)) * (S - 2 * PAD);
  const parts: string[] = [`<rect class="xor-fold-frame" x="${PAD}" y="${PAD}" width="${S - 2 * PAD}" height="${S - 2 * PAD}"/>`];
  const step = hi > 6 ? 2 : hi > 3 ? 1 : 0.5;
  for (let v = 0; v <= hi + 1e-9; v += step) {
    parts.push(
      `<line class="xor-fold-grid" x1="${hx(v).toFixed(1)}" x2="${hx(v).toFixed(1)}" y1="${PAD}" y2="${S - PAD}"/>`,
      `<line class="xor-fold-grid" y1="${hy(v).toFixed(1)}" y2="${hy(v).toFixed(1)}" x1="${PAD}" x2="${S - PAD}"/>`,
    );
    if (Math.abs(v - Math.round(v)) < 1e-9)
      parts.push(
        `<text class="xor-fold-tick" x="${hx(v).toFixed(1)}" y="${S - PAD + 15}" text-anchor="middle">${v}</text>`,
        `<text class="xor-fold-tick" x="${PAD - 6}" y="${(hy(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`,
      );
  }
  parts.push(`<text class="xor-fold-axis" x="${S - PAD}" y="${S - 6}" text-anchor="end">h₁</text>`, `<text class="xor-fold-axis" x="6" y="${PAD + 4}">h₂</text>`);
  if (sep.ok) {
    const [v1, v2] = sep.v;
    const one = clip(box(lo, hi), v1, v2, sep.c);
    if (one.length >= 3) parts.push(`<path class="xor-fold-side" d="${pathOf(one, hx, hy)}"/>`);
    const seg = segment(v1, v2, sep.c, lo, hi);
    if (seg.length === 2)
      parts.push(`<line class="xor-fold-out" x1="${hx(seg[0][0]).toFixed(1)}" y1="${hy(seg[0][1]).toFixed(1)}" x2="${hx(seg[1][0]).toFixed(1)}" y2="${hy(seg[1][1]).toFixed(1)}"/>`);
  } else if (sep.reason?.kind === "cross") {
    for (const t of [0, 1]) {
      const ix = [0, 1, 2, 3].filter((i) => XOR[i] === t);
      parts.push(
        `<line class="xor-fold-hull xor-fold-t${t}" x1="${hx(H[ix[0]][0]).toFixed(1)}" y1="${hy(H[ix[0]][1]).toFixed(1)}" x2="${hx(H[ix[1]][0]).toFixed(1)}" y2="${hy(H[ix[1]][1]).toFixed(1)}"/>`,
      );
    }
  }
  // Inputs that land on one point are drawn side by side and labelled together.
  const groups = new Map<string, number[]>();
  H.forEach((h, i) => {
    const key = `${h[0].toFixed(6)},${h[1].toFixed(6)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(i);
  });
  for (const ix of groups.values()) {
    const [x, y] = [hx(H[ix[0]][0]), hy(H[ix[0]][1])];
    const clash = new Set(ix.map((i) => XOR[i])).size > 1;
    if (clash) parts.push(`<circle class="xor-fold-clash" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${12 + 4 * ix.length}"/>`);
    ix.forEach((i, k) => parts.push(mark(XOR[i], x + (k - (ix.length - 1) / 2) * 9, y, 6.5)));
    const label = ix.map((i) => xs(INPUTS[i])).join(" ");
    const right = x < S / 2;
    parts.push(`<text class="xor-fold-plabel" x="${(x + (right ? 1 : -1) * (10 + 5 * ix.length)).toFixed(1)}" y="${(y - 9).toFixed(1)}" text-anchor="${right ? "start" : "end"}">${label}</text>`);
  }
  return `<svg class="xor-fold-svg" viewBox="0 0 ${S} ${S}" role="img" aria-label="Hidden space: the four inputs after the ReLU layer, and a separating output line when one exists">${parts.join("")}</svg>`;
}

const f = (v: number) => num(Math.abs(v) < 5e-10 ? 0 : v, 2).replace(/\.00$/, "");

/** a·s + b·t + c written plainly: unit coefficients and zero terms left out. */
function linear(terms: Array<[number, string]>, c: number): string {
  let out = "";
  for (const [a, name] of terms) {
    if (Math.abs(a) < 5e-3) continue;
    const mag = Math.abs(a);
    const coef = Math.abs(mag - 1) < 5e-3 ? "" : `${f(mag)} `;
    out += out ? ` ${a < 0 ? "−" : "+"} ${coef}${name}` : `${a < 0 ? "−" : ""}${coef}${name}`;
  }
  if (Math.abs(c) >= 5e-3 || !out) out += out ? ` ${c < 0 ? "−" : "+"} ${f(Math.abs(c))}` : f(c);
  return out;
}

export function verdict(sep: Separation, H: Array<[number, number]>): string {
  if (sep.ok)
    return `Separable in hidden space: the output line ${linear([[sep.v[0], "h₁"], [sep.v[1], "h₂"]], sep.c)} = 0 puts (0, 1) and (1, 0) on its shaded side.`;
  if (sep.reason?.kind === "collide") {
    const { i, j } = sep.reason;
    return `No output line exists: ${xs(INPUTS[i])} and ${xs(INPUTS[j])} are in different classes but both land at h = (${f(H[i][0])}, ${f(H[i][1])}).`;
  }
  return "No output line exists: in hidden space the segment between the two class 1 inputs crosses the segment between the two class 0 inputs.";
}

export function table(hs: [Handle, Handle], a = analyze([toUnit(hs[0]), toUnit(hs[1])])): string {
  const { H, sep } = a;
  const rows = INPUTS.map((x, i) => {
    const out = sep.ok ? sep.v[0] * H[i][0] + sep.v[1] * H[i][1] + sep.c : null;
    return `<tr><td>${xs(x)}</td><td>${XOR[i]}</td><td>(${f(H[i][0])}, ${f(H[i][1])})</td><td>${out === null ? "—" : f(out)}</td></tr>`;
  }).join("");
  const units = hs
    .map((h, k) => {
      const u = toUnit(h);
      return `h${["₁", "₂"][k]} = ReLU(${linear([[u.w[0], "x₁"], [u.w[1], "x₂"]], u.b)})`;
    })
    .join("<br/>");
  return (
    `<p class="xor-fold-units">${units}</p>` +
    `<table class="xor-fold-table"><thead><tr><th scope="col">x</th><th scope="col">XOR</th><th scope="col">h</th><th scope="col">v · h + c</th></tr></thead><tbody>${rows}</tbody></table>` +
    `<p class="xor-fold-verdict">${esc(verdict(sep, H))}</p>`
  );
}

export const SHARE_SEED = 1;
export const SHARE_N = 20000;

export function render(): string {
  const hs = initialHandles();
  const a = analyze([toUnit(hs[0]), toUnit(hs[1])]);
  const share = separableShare(mulberry32(SHARE_SEED), SHARE_N);
  return [
    `<figure class="xor-fold">`,
    `<div class="xor-fold-panels">`,
    `<div class="xor-fold-panel"><p class="xor-fold-title">Input space</p><div data-part="input">${inputPanel(hs)}</div></div>`,
    `<div class="xor-fold-panel"><p class="xor-fold-title">Hidden space, h = ReLU(Wx + b)</p><div data-part="hidden">${hiddenPanel(hs, a)}</div></div>`,
    `</div>`,
    `<div class="xor-fold-below">`,
    `<div data-part="table" aria-live="polite">${table(hs, a)}</div>`,
    `<div class="xor-fold-side-tools"><button type="button" name="reset" disabled>Goodfellow weights</button><button type="button" name="random" disabled>Random placement</button>`,
    `<p class="xor-fold-share">Of ${SHARE_N.toLocaleString("en-US")} random placements (each line through a uniform point of the unit square, direction uniform), ${(share * 100).toFixed(1)}% leave the classes separable in hidden space.</p></div>`,
    `</div>`,
    `<figcaption>Drag a numbered handle to move a unit's line and the arrow to turn it or change |w|; each unit outputs zero on its shaded side. The output line comes from a linear program, (2t − 1)(v · h + c) ≥ 1 for each input with target t, minimizing |v₁| + |v₂|.</figcaption>`,
    `</figure>`,
  ].join("");
}

// Markup for the compute-allocation figure: the refit Chinchilla loss surface
// on a log-log plane of parameters N against training tokens D, with
// iso-compute lines, the compute-optimal ridge, the published models, a pin
// the reader drags, and a readout. The build renders the whole figure at its
// opening pin; the client redraws the same parts from these functions.
//
// The plane is drawn twice, at on-page and at phone proportions, and the
// stylesheet shows one, so SVG text keeps a readable size on a phone.

import { esc, num } from "../../shared/format";
import { FIT, PUBLISHED, loss, optimalD, optimalN, read, ridge, tokensFor, type Reading } from "./model";

export interface State {
  n: number;
  d: number;
  /** Lifetime tokens served, 0 for training only. */
  served: number;
}

/** Decades shown on each axis. */
export const N_RANGE: [number, number] = [8, 12.5];
export const D_RANGE: [number, number] = [9, 14];

export interface Geom {
  key: "wide" | "narrow";
  w: number;
  h: number;
  m: { left: number; right: number; top: number; bottom: number };
}

export const GEOMS: Geom[] = [
  { key: "wide", w: 640, h: 450, m: { left: 56, right: 14, top: 26, bottom: 42 } },
  { key: "narrow", w: 360, h: 410, m: { left: 44, right: 8, top: 24, bottom: 40 } },
];

const lg = Math.log10;
export const xOf = (g: Geom, n: number): number =>
  g.m.left + ((lg(n) - N_RANGE[0]) / (N_RANGE[1] - N_RANGE[0])) * (g.w - g.m.left - g.m.right);
export const yOf = (g: Geom, d: number): number =>
  g.h - g.m.bottom - ((lg(d) - D_RANGE[0]) / (D_RANGE[1] - D_RANGE[0])) * (g.h - g.m.top - g.m.bottom);
export const nAt = (g: Geom, x: number): number =>
  10 ** (N_RANGE[0] + ((x - g.m.left) / (g.w - g.m.left - g.m.right)) * (N_RANGE[1] - N_RANGE[0]));
export const dAt = (g: Geom, y: number): number =>
  10 ** (D_RANGE[0] + ((g.h - g.m.bottom - y) / (g.h - g.m.top - g.m.bottom)) * (D_RANGE[1] - D_RANGE[0]));

/** Keeps a pin inside the plane. */
export function clampPin(n: number, d: number): { n: number; d: number } {
  const c = (v: number, [a, b]: [number, number]) => 10 ** Math.min(b, Math.max(a, lg(v)));
  return { n: c(n, N_RANGE), d: c(d, D_RANGE) };
}

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const pow10 = (e: number): string => `10${String(e).replace(/./g, (c) => SUP[c] ?? c)}`;

/** 4.2 × 10²² */
export function sci(v: number): string {
  const e = Math.floor(lg(v));
  let m = v / 10 ** e;
  let ee = e;
  if (Number(m.toFixed(1)) >= 10) {
    m /= 10;
    ee += 1;
  }
  return `${num(m, 1)} × ${pow10(ee)}`;
}

/** 7.0B, 570B, 1.4T, 260M */
export function count(v: number): string {
  const [div, unit] = v >= 1e12 ? [1e12, "T"] : v >= 1e9 ? [1e9, "B"] : v >= 1e6 ? [1e6, "M"] : [1e3, "K"];
  const x = v / div;
  return `${x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(0) : x.toFixed(1)}${unit}`;
}

const LEVELS = [1.9, 1.95, 2.0, 2.05, 2.1, 2.2, 2.3, 2.4, 2.6, 2.8, 3.0, 3.3];
const LABELED = new Set([1.9, 2.0, 2.1, 2.2, 2.4, 2.6, 3.0]);

function contour(g: Geom, l: number): { d: string; label: { x: number; y: number } | null } {
  const pts: string[] = [];
  let label: { x: number; y: number } | null = null;
  const steps = 160;
  for (let i = 0; i <= steps; i++) {
    const u = N_RANGE[0] + ((N_RANGE[1] - N_RANGE[0]) * i) / steps;
    const dd = tokensFor(10 ** u, l);
    if (!Number.isFinite(dd) || lg(dd) > D_RANGE[1] + 1.5) continue;
    const x = xOf(g, 10 ** u);
    const y = yOf(g, dd);
    pts.push(`${pts.length ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`);
    if (i === steps && lg(dd) >= D_RANGE[0] && lg(dd) <= D_RANGE[1] - 0.15) label = { x, y };
  }
  return { d: pts.join(""), label };
}

function poly(g: Geom, pts: Array<{ n: number; d: number }>): string {
  return pts.map((p, i) => `${i ? "L" : "M"}${xOf(g, p.n).toFixed(1)} ${yOf(g, p.d).toFixed(1)}`).join("");
}

/** The serving volumes the range input steps through: none, then 10^10 to 10^15 tokens in quarter decades. */
export const SERVED_STEPS = 21;
export const servedAt = (i: number): number => (i <= 0 ? 0 : 10 ** (10 + (i - 1) * 0.25));
export function servedIndex(s: number): number {
  if (s <= 0) return 0;
  return Math.max(1, Math.min(SERVED_STEPS, Math.round((lg(s) - 10) / 0.25) + 1));
}
export const servedText = (s: number): string => (s <= 0 ? "none" : `${count(s)} tokens`);

function pinLabel(st: State): string {
  return `Your model: ${count(st.n)} parameters trained on ${count(st.d)} tokens, predicted loss ${loss(st.n, st.d).toFixed(3)}. Arrow keys move it; shift for larger steps.`;
}

export function svg(g: Geom, st: State, r: Reading = read(st.n, st.d, st.served)): string {
  const { w, h, m } = g;
  const pw = w - m.left - m.right;
  const ph = h - m.top - m.bottom;
  const out: string[] = [];
  const cls = (s: string) => `compute-allocation-${s}`;

  // Decade grid and ticks.
  for (let e = Math.ceil(N_RANGE[0]); e <= N_RANGE[1]; e++) {
    const x = xOf(g, 10 ** e);
    out.push(`<line class="${cls("grid")}" x1="${x}" x2="${x}" y1="${m.top}" y2="${h - m.bottom}"/>`);
    out.push(`<text class="${cls("tick")}" x="${x}" y="${h - m.bottom + 15}" text-anchor="middle">${pow10(e)}</text>`);
  }
  for (let e = Math.ceil(D_RANGE[0]); e <= D_RANGE[1]; e++) {
    const y = yOf(g, 10 ** e);
    out.push(`<line class="${cls("grid")}" x1="${m.left}" x2="${w - m.right}" y1="${y}" y2="${y}"/>`);
    out.push(`<text class="${cls("tick")}" x="${m.left - 5}" y="${y + 4}" text-anchor="end">${pow10(e)}</text>`);
  }
  out.push(`<text class="${cls("axis")}" x="${w - m.right}" y="${h - 6}" text-anchor="end">parameters N</text>`);
  out.push(`<text class="${cls("axis")}" x="${m.left - 5}" y="${m.top - 10}" text-anchor="end">D</text><text class="${cls("axis")}" x="${m.left + 2}" y="${m.top - 10}">training tokens</text>`);

  // Everything inside the plane is clipped by a nested viewport.
  out.push(`<svg x="${m.left}" y="${m.top}" width="${pw}" height="${ph}" viewBox="${m.left} ${m.top} ${pw} ${ph}" overflow="hidden">`);
  // Iso-compute lines, C = 6ND.
  for (let k = 18; k <= 27; k++) {
    const c = 10 ** k;
    const n0 = 10 ** N_RANGE[0];
    const n1 = 10 ** N_RANGE[1];
    out.push(`<line class="${cls("iso")}" x1="${xOf(g, n0)}" y1="${yOf(g, c / 6 / n0)}" x2="${xOf(g, n1)}" y2="${yOf(g, c / 6 / n1)}"/>`);
  }
  for (const l of LEVELS) {
    const c = contour(g, l);
    out.push(`<path class="${cls("contour")}" d="${c.d}"/>`);
  }
  // The pin's own iso-compute line.
  {
    const n0 = 10 ** N_RANGE[0];
    const n1 = 10 ** N_RANGE[1];
    out.push(
      `<line class="${cls("own")}" x1="${xOf(g, n0)}" y1="${yOf(g, r.train / 6 / n0)}" x2="${xOf(g, n1)}" y2="${yOf(g, r.train / 6 / n1)}"/>`,
    );
  }
  // Training-only ridge: a straight line in log-log.
  const rn0 = optimalN(1e16);
  const rn1 = optimalN(1e30);
  out.push(`<line class="${cls("ridge")}" x1="${xOf(g, rn0)}" y1="${yOf(g, optimalD(1e16))}" x2="${xOf(g, rn1)}" y2="${yOf(g, optimalD(1e30))}"/>`);
  if (st.served > 0) out.push(`<path class="${cls("serve-ridge")}" d="${poly(g, ridge(st.served, FIT.E + 0.03, 3.6, 70))}"/>`);
  out.push(`</svg>`);

  // Contour and iso-compute labels, outside the clip so they never cut.
  for (const l of LEVELS) {
    if (!LABELED.has(l)) continue;
    const c = contour(g, l);
    if (c.label) out.push(`<text class="${cls("clabel")}" x="${c.label.x - 3}" y="${c.label.y - 3}" text-anchor="end">L = ${l.toFixed(1)}</text>`);
  }
  for (let k = 19; k <= 26; k++) {
    if (g.key === "narrow" && k % 2) continue;
    const c = 10 ** k;
    // Where the line enters the plane: the left edge or the top edge.
    const dLeft = c / 6 / 10 ** N_RANGE[0];
    if (lg(dLeft) <= D_RANGE[1] && lg(dLeft) >= D_RANGE[0]) {
      out.push(`<text class="${cls("isolabel")}" x="${m.left + 3}" y="${yOf(g, dLeft) + 11}">${pow10(k)}</text>`);
    } else if (lg(dLeft) > D_RANGE[1]) {
      const nTop = c / 6 / 10 ** D_RANGE[1];
      if (lg(nTop) <= N_RANGE[1] - 0.2) out.push(`<text class="${cls("isolabel")}" x="${xOf(g, nTop) + 3}" y="${m.top + 11}">${pow10(k)}</text>`);
    }
  }

  // Compute-optimal point at the pin's compute, and the cheapest point for its loss.
  const ox = xOf(g, r.opt.n);
  const oy = yOf(g, r.opt.d);
  out.push(`<path class="${cls("opt")}" d="M${ox} ${oy - 6}L${ox + 6} ${oy}L${ox} ${oy + 6}L${ox - 6} ${oy}Z"/>`);
  if (st.served > 0 && r.cheapest) {
    const cx = xOf(g, r.cheapest.n);
    const cy = yOf(g, r.cheapest.d);
    out.push(`<circle class="${cls("cheap")}" cx="${cx}" cy="${cy}" r="6"/>`);
  }

  // Published models.
  for (const p of PUBLISHED) {
    const x = xOf(g, p.n);
    const y = yOf(g, p.d);
    const left = p.id === "gopher" || p.id === "llama2-70b" || p.id === "llama7b";
    const below = p.id === "gpt3" || p.id === "llama7b";
    out.push(
      `<g class="${cls("pub")}" data-id="${p.id}" tabindex="0" role="button" aria-label="${esc(`${p.label}: ${count(p.n)} parameters, ${count(p.d)} tokens, predicted loss ${loss(p.n, p.d).toFixed(3)}. Press Enter to move your model here.`)}">`,
      `<rect class="${cls("pubhit")}" x="${x - 9}" y="${y - 9}" width="18" height="18"/>`,
      `<rect class="${cls("pubmark")}" x="${x - 4}" y="${y - 4}" width="8" height="8"/>`,
      `<text class="${cls("publabel")}" x="${left ? x - 8 : x + 8}" y="${below ? y + 15 : y - 6}" text-anchor="${left ? "end" : "start"}">${p.label}</text>`,
      `</g>`,
    );
  }

  // The reader's pin.
  const px = xOf(g, st.n);
  const py = yOf(g, st.d);
  out.push(
    `<g class="${cls("pin")}" tabindex="0" role="button" aria-roledescription="draggable point" aria-label="${esc(pinLabel(st))}">`,
    `<circle class="${cls("pinhit")}" cx="${px}" cy="${py}" r="16"/>`,
    `<circle class="${cls("pindot")}" cx="${px}" cy="${py}" r="7"/>`,
    `</g>`,
  );

  const label = `Loss contours of the refit Chinchilla surface over parameters and training tokens, with iso-compute lines, the compute-optimal ridge and five published models.`;
  return `<svg class="${cls("svg")} ${cls(`svg-${g.key}`)}" viewBox="0 0 ${w} ${h}" role="group" aria-label="${label}">${out.join("")}</svg>`;
}

export function readout(st: State, r: Reading = read(st.n, st.d, st.served)): string {
  const serving = st.served > 0;
  const head = `<tr><th scope="col"></th><th scope="col">N</th><th scope="col">D</th><th scope="col">D/N</th><th scope="col">${serving ? "total" : "training"} FLOPs</th><th scope="col">loss</th></tr>`;
  const row = (name: string, tone: string, n: number, d: number, flops: number, l: number, extra = "") =>
    `<tr data-tone="${tone}"><th scope="row">${name}</th><td>${count(n)}</td><td>${count(d)}</td><td>${(d / n).toFixed(d / n < 10 ? 1 : 0)}</td><td>${sci(flops)}</td><td>${l.toFixed(3)}${extra}</td></tr>`;
  const gap = r.gap >= 0.0005 ? ` <span class="compute-allocation-gap">+${r.gap.toFixed(3)}</span>` : "";
  const rows = [
    row("Your model", "pin", st.n, st.d, r.pin.total, r.l, gap),
    row("Optimal, same compute", "opt", r.opt.n, r.opt.d, serving ? r.opt.n * 6 * r.opt.d + 2 * r.opt.n * st.served : r.train, r.opt.l),
  ];
  if (serving && r.cheapest) rows.push(row("Cheapest, same loss", "cheap", r.cheapest.n, r.cheapest.d, r.cheapest.total, r.l));
  const table = `<table class="compute-allocation-table"><thead>${head}</thead><tbody>${rows.join("")}</tbody></table>`;

  let note: string;
  if (serving && r.cheapest) {
    const ratio = r.pin.total / r.cheapest.total;
    note =
      ratio < 1.0005
        ? `With ${servedText(st.served)} served, your model is already the cheapest way to reach its loss.`
        : `With ${servedText(st.served)} served, training plus serving your model costs ${ratio.toFixed(ratio < 1.1 ? 3 : 2)}× the least total compute for the same loss.`;
  } else {
    note = `Training alone, the optimum at ${sci(r.train)} FLOPs is ${count(r.opt.n)} parameters on ${count(r.opt.d)} tokens.`;
  }
  const be =
    r.breakEven > 0
      ? `Your model is the cheapest way to its loss if it serves ${count(r.breakEven)} tokens over its life.`
      : `Your model is larger than compute-optimal for its loss, so no serving volume makes it the cheapest way there.`;
  return `${table}<p class="compute-allocation-note">${note} ${be}</p>`;
}

export interface Props {
  pin?: string;
  served?: string | number;
}

export function initialState(props: Props): State {
  const p = PUBLISHED.find((x) => x.id === props.pin) ?? PUBLISHED.find((x) => x.id === "llama7b")!;
  const s = Number(props.served ?? 0);
  return { n: p.n, d: p.d, served: Number.isFinite(s) && s > 0 ? servedAt(servedIndex(s)) : 0 };
}

export function render(props: Props): string {
  const st = initialState(props);
  const r = read(st.n, st.d, st.served);
  const idx = servedIndex(st.served);
  return [
    `<figure class="compute-allocation" data-n="${st.n}" data-d="${st.d}" data-served="${st.served}">`,
    `<div class="compute-allocation-plot" data-part="plot">${GEOMS.map((g) => svg(g, st, r)).join("")}</div>`,
    `<div class="compute-allocation-serve"><label class="compute-allocation-slider"><span>Lifetime tokens served <output name="served-out">${servedText(st.served)}</output></span><input type="range" name="served" min="0" max="${SERVED_STEPS}" step="1" value="${idx}" aria-valuetext="${servedText(st.served)}" disabled></label></div>`,
    `<div class="compute-allocation-readout" data-part="readout" aria-live="polite">${readout(st, r)}</div>`,
    `<figcaption>Drag the circle, or focus it and use the arrow keys; click a published model to move there. Contours are the predicted loss L(N, D) under the Besiroglu et al. refit; gray lines are training compute 6ND in FLOPs, the solid blue line is the compute-optimal ridge, and the diamond is the optimum at your model's compute. With a serving volume, each served token adds 2N FLOPs; the dashed orange line is then the allocation with the least total compute for each loss, and the hollow circle is that allocation at your model's loss.</figcaption>`,
    `</figure>`,
  ].join("");
}

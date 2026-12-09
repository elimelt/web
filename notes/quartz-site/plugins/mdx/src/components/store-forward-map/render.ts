// Markup for the store-to-load forwarding map. The build renders the default
// pair in full; the client redraws the chart, byte diagram and readout from
// the same functions when the reader picks a pair or an offset.

import { esc, num } from "../../shared/format";
import {
  cellAt,
  cells,
  clampOffset,
  insideFacts,
  isWidth,
  LINE,
  pairSummary,
  SAMPLES,
  storeLineOffset,
  WIDTHS,
  type Cell,
  type Outcome,
} from "./model";

export interface State {
  s: number;
  l: number;
  d: number;
}

interface Props {
  store?: unknown;
  load?: unknown;
  offset?: unknown;
}

const f = (x: number): string => x.toFixed(1);
const cyc = (x: number): string => (x >= 10 ? x.toFixed(1) : x.toFixed(2));
const signed = (d: number): string => (d > 0 ? `+${d}` : num(d, 0));

export const OUTCOME_LABEL: Record<Outcome, string> = {
  independent: "no shared byte",
  zero: "zero-latency",
  forwarded: "forwarded",
  blocked: "forwarding failed",
};

const OUTCOME_TEXT: Record<Outcome, string> = {
  independent: "no dependency, so this is the loop's throughput",
  zero: "no forwarding latency in the chain",
  forwarded: "the store buffer forwarded the data",
  blocked: "forwarding failed; the load waited for the store to reach L1",
};

interface Geo {
  W: number;
  H: number;
  M: { left: number; right: number; top: number; bottom: number };
}
const WIDE: Geo = { W: 640, H: 236, M: { left: 52, right: 10, top: 30, bottom: 40 } };
const NARROW: Geo = { W: 400, H: 280, M: { left: 48, right: 8, top: 30, bottom: 44 } };
export const YMAX = 30;

function band(g: Geo, n: number, i: number): { x: number; w: number } {
  const w = (g.W - g.M.left - g.M.right) / n;
  return { x: g.M.left + i * w, w };
}

const y = (g: Geo, v: number): number => g.M.top + (1 - Math.min(v, YMAX) / YMAX) * (g.H - g.M.top - g.M.bottom);

export function chartSvg(st: State, narrow = false): string {
  const g = narrow ? NARROW : WIDE;
  const { W, H, M } = g;
  const cs = cells(st.s, st.l);
  const n = cs.length;
  const out: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" class="stfwd-chart" style="aspect-ratio: ${W} / ${H}" role="img" aria-label="${esc(
      `Measured cycles per store-load step for a ${st.s}-byte store and a ${st.l}-byte load at offsets ${num(-st.l, 0)} to +${st.s}`,
    )}">`,
  ];
  // Selected column, behind everything else.
  const sel = cs.findIndex((c) => c.d === st.d);
  const sb = band(g, n, sel);
  out.push(`<rect class="stfwd-selcol" x="${f(sb.x)}" y="${M.top}" width="${f(sb.w)}" height="${H - M.top - M.bottom}"/>`);
  for (const v of [0, 5, 10, 15, 20, 25, 30]) {
    const yy = f(y(g, v));
    out.push(`<line class="stfwd-grid" x1="${M.left}" x2="${W - M.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="stfwd-tick" x="${M.left - 5}" y="${f(y(g, v) + 4)}" text-anchor="end">${v}</text>`);
  }
  // Bracket over the offsets at which the load lies inside the store.
  if (st.l <= st.s) {
    const a = band(g, n, st.l); // d = 0
    const b = band(g, n, st.l + st.s - st.l); // d = S - L
    const x0 = a.x + 1;
    const x1 = b.x + b.w - 1;
    const yb = M.top - 9;
    out.push(`<path class="stfwd-bracket" d="M${f(x0)} ${yb + 5}V${yb}H${f(x1)}V${yb + 5}"/>`);
    const label = "load inside store";
    const half = label.length * 3.1;
    const mid = (x0 + x1) / 2;
    const lx = Math.max(M.left + half, Math.min(W - M.right - half, mid));
    out.push(`<text class="stfwd-brlabel" x="${f(lx)}" y="${yb - 4}" text-anchor="middle">${label}</text>`);
  }
  cs.forEach((c, i) => {
    const b = band(g, n, i);
    const bw = Math.max(1, b.w * (b.w > 4 ? 0.74 : 0.9));
    const bx = b.x + (b.w - bw) / 2;
    const top = y(g, c.med);
    out.push(`<rect class="stfwd-bar stfwd-o-${c.outcome}" x="${f(bx)}" y="${f(top)}" width="${f(bw)}" height="${f(y(g, 0) - top)}"/>`);
    if (b.w >= 4 && c.q3 - c.q1 > 0.2) {
      const cx = f(b.x + b.w / 2);
      out.push(`<line class="stfwd-iqr" x1="${cx}" x2="${cx}" y1="${f(y(g, c.q1))}" y2="${f(y(g, c.q3))}"/>`);
    }
    if (c.med > YMAX) out.push(`<text class="stfwd-tick" x="${f(b.x + b.w / 2)}" y="${M.top - 1}" text-anchor="middle">▲</text>`);
    out.push(`<rect class="stfwd-hit" data-d="${c.d}" x="${f(b.x)}" y="${M.top}" width="${f(b.w)}" height="${H - M.top - M.bottom + 18}"><title>${esc(
      `${signed(c.d)}: ${cyc(c.med)} cycles, ${OUTCOME_LABEL[c.outcome]}`,
    )}</title></rect>`);
  });
  // Offset ticks: the ends, 0 and S - L; drop a label that would collide.
  const want = [...new Set([-st.l, 0, st.s - st.l, st.s])].sort((a, b) => a - b);
  const minGap = narrow ? 30 : 26;
  const kept: { d: number; x: number }[] = [];
  for (const d of want) {
    const b = band(g, n, d + st.l);
    const x = b.x + b.w / 2;
    if (kept.length && x - kept[kept.length - 1].x < minGap) {
      if (d === 0 || d === st.s) kept.pop();
      else continue;
    }
    kept.push({ d, x });
  }
  for (const k of kept) {
    out.push(`<line class="stfwd-axis" x1="${f(k.x)}" x2="${f(k.x)}" y1="${H - M.bottom}" y2="${H - M.bottom + 4}"/>`);
    out.push(`<text class="stfwd-tick" x="${f(k.x)}" y="${H - M.bottom + 16}" text-anchor="middle">${signed(k.d)}</text>`);
  }
  out.push(`<line class="stfwd-axis" x1="${M.left}" x2="${W - M.right}" y1="${H - M.bottom}" y2="${H - M.bottom}"/>`);
  out.push(`<text class="stfwd-axtitle" x="${M.left + (W - M.left - M.right) / 2}" y="${H - 4}" text-anchor="middle">load offset from the store's first byte</text>`);
  const ym = M.top + (H - M.top - M.bottom) / 2;
  // The rotated title's glyphs run from about x = 1 to x = 14; the widest tick
  // label ("30") starts about 16 units left of M.left - 5, so the two never meet.
  out.push(`<text class="stfwd-axtitle" x="12" y="${f(ym)}" text-anchor="middle" transform="rotate(-90 12 ${f(ym)})">cycles per step</text>`);
  out.push(`</svg>`);
  return out.join("");
}

/** The store's and the load's bytes on one address line, with 64-byte line boundaries. */
export function bytesSvg(st: State, narrow = false): string {
  const W = narrow ? 400 : 640;
  const H = 70;
  const lab = narrow ? 40 : 46;
  const lo = -st.l;
  const hi = st.s + st.l;
  const px = (W - lab - 6) / (hi - lo);
  const x = (b: number) => lab + (b - lo) * px;
  const c = cellAt(st.s, st.l, st.d);
  const so = storeLineOffset(st.s);
  const out: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" class="stfwd-bytes" style="aspect-ratio: ${W} / ${H}" role="img" aria-label="${esc(
      `Store bytes 0 to ${st.s - 1}; load bytes ${num(st.d, 0)} to ${num(st.d + st.l - 1, 0)}`,
    )}">`,
  ];
  for (let b = lo; b <= hi; b++) {
    if ((so + b) % LINE === 0) {
      out.push(`<line class="stfwd-linebd" x1="${f(x(b))}" x2="${f(x(b))}" y1="4" y2="58"/>`);
    }
  }
  out.push(`<text class="stfwd-rowlab" x="0" y="23">store</text><text class="stfwd-rowlab" x="0" y="47">load</text>`);
  out.push(`<rect class="stfwd-st" x="${f(x(0))}" y="12" width="${f(st.s * px)}" height="15"/>`);
  if (st.s >= 16) {
    for (let b = 8; b < st.s; b += 8) {
      out.push(`<line class="stfwd-chunk" x1="${f(x(b))}" x2="${f(x(b))}" y1="12" y2="27"/>`);
    }
  }
  // A load that shares no byte with the store takes the legend's "no shared byte" fill.
  if (c.rel === "disjoint") out.push(`<rect class="stfwd-ov stfwd-o-independent" x="${f(x(st.d))}" y="36" width="${f(st.l * px)}" height="15"/>`);
  out.push(`<rect class="stfwd-ld" x="${f(x(st.d))}" y="36" width="${f(st.l * px)}" height="15"/>`);
  const o0 = Math.max(0, st.d);
  const o1 = Math.min(st.s, st.d + st.l);
  if (o1 > o0) out.push(`<rect class="stfwd-ov stfwd-o-${c.outcome}" x="${f(x(o0))}" y="36" width="${f((o1 - o0) * px)}" height="15"/>`);
  out.push(`<text class="stfwd-tick" x="${f(x(0))}" y="67" text-anchor="middle">0</text>`);
  out.push(`<text class="stfwd-tick" x="${f(x(st.s))}" y="67" text-anchor="middle">${st.s}</text>`);
  out.push(`</svg>`);
  return out.join("");
}

function geometry(st: State, c: Cell): string {
  const last = st.d + st.l - 1;
  let text: string;
  if (c.rel === "disjoint") text = "The load shares no byte with the store";
  else if (c.rel === "contained") {
    text = st.l === 1 ? `Load byte ${st.d} lies inside the store` : `Load bytes ${st.d}–${last} lie inside the store`;
    const facts = insideFacts(st.s, st.l, st.d);
    if (facts.length) text += ` (${facts.join("; ")})`;
  } else text = `${c.overlap} of the load's ${st.l} bytes come from the store, the rest from the cache`;
  if (c.split) text += "; it crosses a 64-byte line";
  return text + ".";
}

export function readoutHtml(st: State): string {
  const c = cellAt(st.s, st.l, st.d);
  const iqr = c.q3 - c.q1 > 0.05 ? `, IQR ${cyc(c.q1)}–${cyc(c.q3)}` : ", IQR under 0.05";
  return (
    `<span class="stfwd-r1"><b>${st.s}-byte store, ${st.l}-byte load at ${signed(st.d)}</b></span>` +
    `<span class="stfwd-r2">${esc(geometry(st, c))}</span>` +
    `<span class="stfwd-r3"><b>${cyc(c.med)} cycles</b> per step (median of ${SAMPLES}${iqr}): ${OUTCOME_TEXT[c.outcome]}.</span>`
  );
}

export function matrixHtml(st: State): string {
  const parts: string[] = [`<span class="stfwd-mcorner" aria-hidden="true">st \\ ld</span>`];
  for (const l of WIDTHS) parts.push(`<span class="stfwd-mhead" aria-hidden="true">${l}</span>`);
  for (const s of WIDTHS) {
    parts.push(`<span class="stfwd-mhead" aria-hidden="true">${s}</span>`);
    for (const l of WIDTHS) {
      const p = pairSummary(s, l);
      const frac = p.contained ? p.forwarded / p.contained : 0;
      const label = p.contained ? `${p.forwarded}/${p.contained}` : "–";
      const aria = p.contained
        ? `${s}-byte store, ${l}-byte load: ${p.forwarded} of ${p.contained} contained offsets forwarded`
        : `${s}-byte store, ${l}-byte load: no contained offset`;
      const pressed = s === st.s && l === st.l;
      parts.push(
        `<button type="button" name="pair-${s}-${l}" style="--stfwd-frac: ${frac.toFixed(2)}" aria-pressed="${pressed}" aria-label="${esc(aria)}" disabled>${label}</button>`,
      );
    }
  }
  return parts.join("");
}

export function initial(props: Props): State {
  const s0 = Number(props.store ?? 16);
  const l0 = Number(props.load ?? 4);
  const s = isWidth(s0) ? s0 : 16;
  const l = isWidth(l0) ? l0 : 4;
  return { s, l, d: clampOffset(s, l, Number(props.offset ?? 0)) };
}

export function sliderText(st: State): string {
  const c = cellAt(st.s, st.l, st.d);
  return `offset ${signed(st.d)} bytes, ${cyc(c.med)} cycles, ${OUTCOME_LABEL[c.outcome]}`;
}

export function render(props: Props = {}): string {
  const st = initial(props);
  const key = (["independent", "zero", "forwarded", "blocked"] as Outcome[])
    .map((o) => `<span><i class="stfwd-sw stfwd-o-${o}"></i>${OUTCOME_LABEL[o]}</span>`)
    .join("");
  return `<figure class="stfwd">
<p class="stfwd-label">Store width (rows) × load width (columns), in bytes: contained offsets that forwarded</p>
<div class="stfwd-matrix" data-part="matrix" role="group" aria-label="Store and load widths">${matrixHtml(st)}</div>
<p class="stfwd-label">Measured core cycles per store-load step at each load offset</p>
<div class="stfwd-plot" data-part="chart">${chartSvg(st)}</div>
<p class="stfwd-key">${key}</p>
<div class="stfwd-plot" data-part="bytes">${bytesSvg(st)}</div>
<label class="stfwd-slider"><span>Load offset <output name="offset-out">${signed(st.d)}</output></span><input type="range" name="offset" min="${-st.l}" max="${st.s}" step="1" value="${st.d}" aria-valuetext="${esc(sliderText(st))}" autocomplete="off" disabled></label>
<p class="stfwd-readout" data-part="readout" aria-live="polite">${readoutHtml(st)}</p>
<figcaption>Replay of stfwd_lat.c on a 4-vCPU KVM guest (Xeon, Granite Rapids). Each bar is the median over ${SAMPLES} runs of a dependency chain in which the store's data is the previous load's result; the vertical line is the interquartile range. Below 2.5 cycles the chain shows no forwarding latency; at 12 cycles or more forwarding failed. Dashed lines in the byte diagram are 64-byte line boundaries; ticks inside a wide store mark its 8-byte chunks.</figcaption>
</figure>`;
}

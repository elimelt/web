// Markup for the padding-pruning figure: the 1500-position encoder window of
// one clip (content, kept padding, cut), the measured time of the encoder
// blocks against the number of positions they process, and a readout of the
// encoder time with and without pruning. The build renders the whole figure
// with its controls disabled; client.ts redraws the same parts.

import { esc, num } from "../../shared/format";
import { COST, MODELS, N_CTX, MIN_CUT, blocksMs, encoderMs, plan, speedup, type ModelName, type Plan, type Strategy } from "./model";

export interface Props {
  model?: unknown;
  strategy?: unknown;
  clip?: unknown;
  param?: unknown;
  caption?: unknown;
}

export interface State {
  model: ModelName;
  strategy: Strategy;
  /** Clip length in seconds. */
  clip: number;
  /** Margin k in positions (fixed). */
  k: number;
  /** Kept fraction of the padding in percent (percent). */
  pct: number;
}

export const CLIP = { min: 1, max: 30, step: 0.5 };
export const K = { min: 0, max: 250, step: 10 };
export const PCT = { min: 0, max: 50, step: 5 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const snap = (v: number, r: { min: number; max: number; step: number }) => clamp(Math.round(v / r.step) * r.step, r.min, r.max);

export function initial(props: Props = {}): State {
  const model = MODELS.includes(props.model as ModelName) ? (props.model as ModelName) : "base";
  const strategy: Strategy = props.strategy === "none" || props.strategy === "percent" ? props.strategy : "fixed";
  const clip = snap(Number.isFinite(Number(props.clip)) && props.clip !== undefined ? Number(props.clip) : 5, CLIP);
  const p = Number(props.param);
  const k = strategy === "fixed" && Number.isFinite(p) && props.param !== undefined ? snap(p, K) : 50;
  const pct = strategy === "percent" && Number.isFinite(p) && props.param !== undefined ? snap(p, PCT) : 20;
  return { model, strategy, clip, k, pct };
}

export function planOf(s: State): Plan {
  return plan(s.clip, s.strategy, s.strategy === "percent" ? s.pct / 100 : s.k);
}

const STRAT_LABEL: Record<Strategy, string> = { none: "Full window", fixed: "Fixed margin", percent: "Percent kept" };

// ---- the window strip -------------------------------------------------------

export const SW = 640;
export const SH = 62;
const SX0 = 8;
const SX1 = SW - 8;
const sx = (pos: number) => SX0 + (pos / N_CTX) * (SX1 - SX0);

export function strip(p: Plan): string {
  const y = 6;
  const h = 26;
  const rect = (cls: string, a: number, b: number) =>
    b > a ? `<rect class="${cls}" x="${sx(a).toFixed(1)}" y="${y}" width="${(sx(b) - sx(a)).toFixed(1)}" height="${h}"/>` : "";
  const a1 = p.content;
  const a2 = a1 + p.keepAfter;
  const a3 = a2 + p.cut;
  const out = [
    `<svg viewBox="0 0 ${SW} ${SH}" class="padprn-strip" role="img" aria-label="${esc(stripLabel(p))}">`,
    rect("padprn-content", 0, a1),
    rect("padprn-kept", a1, a2),
    rect("padprn-cut", a2, a3),
    rect("padprn-kept", a3, N_CTX),
    `<rect class="padprn-frame" x="${SX0}" y="${y}" width="${SX1 - SX0}" height="${h}"/>`,
  ];
  for (const s of [0, 10, 20, 30]) {
    const x = sx(s * 50);
    const anchor = s === 0 ? "start" : s === 30 ? "end" : "middle";
    out.push(`<line class="padprn-tickmark" x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${y + h}" y2="${y + h + 4}"/>`);
    out.push(`<text class="padprn-stick" x="${x.toFixed(1)}" y="${SH - 6}" text-anchor="${anchor}">${s} s</text>`);
  }
  out.push(`</svg>`);
  return out.join("");
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function stripLabel(p: Plan): string {
  return p.applied
    ? `Encoder window of 1500 positions: ${plural(p.content, "content position")}, ${plural(p.keepAfter + p.keepEnd, "padding position")} kept, ${p.cut} cut.`
    : `Encoder window of 1500 positions: ${plural(p.content, "content position")}, all 1500 processed.`;
}

// ---- the cost chart ---------------------------------------------------------

export const W = 640;
export const H = 252;
// Room for "1000" and the rotated axis title at the phone font size (20 units).
export const M = { left: 84, right: 16, top: 12, bottom: 56 };
const Y_TITLE_X = 16;

export function yMax(model: ModelName): number {
  const top = Math.max(...COST[model].max);
  const step = top > 1000 ? 1000 : top > 400 ? 200 : 100;
  return Math.ceil(top / step) * step;
}

export function yTicks(model: ModelName): number[] {
  const top = yMax(model);
  const step = top > 2000 ? 1000 : top > 800 ? 200 : top > 400 ? 100 : 50;
  const ticks: number[] = [];
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v);
  // Keep at most six labels so they stay readable on a phone.
  return ticks.length > 6 ? ticks.filter((_, i) => i % 2 === 0) : ticks;
}

export function chartScales(model: ModelName) {
  const top = yMax(model);
  const x = (T: number) => M.left + 8 + (T / N_CTX) * (W - M.left - M.right - 16);
  const y = (ms: number) => M.top + (1 - ms / top) * (H - M.top - M.bottom);
  return { x, y };
}

export function chart(s: State, p: Plan): string {
  const m = COST[s.model];
  const { x, y } = chartScales(s.model);
  const out: string[] = [
    `<svg viewBox="0 0 ${W} ${H}" class="padprn-chart" role="img" aria-label="${esc(chartLabel(s, p))}">`,
  ];
  for (const v of yTicks(s.model)) {
    const yy = y(v).toFixed(1);
    out.push(`<line class="padprn-grid" x1="${M.left}" x2="${W - M.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="padprn-tick" x="${M.left - 8}" y="${(+yy + 4).toFixed(1)}" text-anchor="end">${v}</text>`);
  }
  for (const T of [0, 500, 1000, 1500]) {
    out.push(`<text class="padprn-tick" x="${x(T).toFixed(1)}" y="${H - M.bottom + 20}" text-anchor="middle">${T}</text>`);
  }
  out.push(`<text class="padprn-axis" x="${(M.left + W - M.right) / 2}" y="${H - 7}" text-anchor="middle">positions processed</text>`);
  const ym = (M.top + H - M.bottom) / 2;
  out.push(`<text class="padprn-axis" x="${Y_TITLE_X}" y="${ym}" text-anchor="middle" dominant-baseline="middle" transform="rotate(-90 ${Y_TITLE_X} ${ym})">blocks, ms</text>`);
  // Measured medians joined by the interpolation the readout uses, with min–max
  // whiskers. The line starts at the first measured length (50 positions, a
  // 1 s clip), the shortest window the controls can produce.
  const pts = [...m.T.map((T, i) => `${x(T).toFixed(1)},${y(m.median[i]).toFixed(1)}`)].join(" ");
  out.push(`<polyline class="padprn-line" points="${pts}"/>`);
  m.T.forEach((T, i) => {
    const xx = x(T).toFixed(1);
    out.push(`<line class="padprn-whisker" x1="${xx}" x2="${xx}" y1="${y(m.min[i]).toFixed(1)}" y2="${y(m.max[i]).toFixed(1)}"/>`);
    out.push(`<circle class="padprn-pt" cx="${xx}" cy="${y(m.median[i]).toFixed(1)}" r="3.2"/>`);
  });
  // The full window and the pruned length.
  const full = blocksMs(s.model, N_CTX);
  const now = blocksMs(s.model, p.kept);
  out.push(`<circle class="padprn-full" cx="${x(N_CTX).toFixed(1)}" cy="${y(full).toFixed(1)}" r="5.5"/>`);
  if (p.kept < N_CTX) {
    // The pruned length: a diamond, so it reads apart from the round measured points.
    const xk = x(p.kept);
    const yk = y(now);
    const d = 7;
    out.push(`<line class="padprn-cursor" x1="${xk.toFixed(1)}" x2="${xk.toFixed(1)}" y1="${M.top}" y2="${H - M.bottom}"/>`);
    out.push(
      `<polygon class="padprn-now" points="${xk.toFixed(1)},${(yk - d).toFixed(1)} ${(xk + d).toFixed(1)},${yk.toFixed(1)} ${xk.toFixed(1)},${(yk + d).toFixed(1)} ${(xk - d).toFixed(1)},${yk.toFixed(1)}"/>`,
    );
  }
  out.push(`</svg>`);
  return out.join("");
}

export function chartLabel(s: State, p: Plan): string {
  if (p.kept === N_CTX) {
    return `Measured time of Whisper ${s.model}'s encoder blocks against positions processed; all 1500 positions take ${fmtMs(blocksMs(s.model, N_CTX))}.`;
  }
  return `Measured time of Whisper ${s.model}'s encoder blocks against positions processed; ${p.kept} positions take ${fmtMs(blocksMs(s.model, p.kept))} against ${fmtMs(blocksMs(s.model, N_CTX))} for 1500.`;
}

export const fmtMs = (ms: number) => `${ms >= 100 ? ms.toFixed(0) : ms.toFixed(1)} ms`;

// ---- readout ----------------------------------------------------------------

export function readout(s: State, p: Plan): string {
  const fullMs = encoderMs(s.model, N_CTX);
  const nowMs = encoderMs(s.model, p.kept);
  let first: string;
  if (p.content === N_CTX) first = `${plural(p.content, "content position")}; no padding to cut.`;
  else if (s.strategy === "none") first = `${plural(p.content, "content position")}; Whisper processes all 1500.`;
  else if (!p.applied) first = `${plural(p.content, "content position")}; the cut would be under ${MIN_CUT} positions, so nothing is pruned.`;
  else first = `${plural(p.content, "content position")}, ${p.keepAfter + p.keepEnd} padding kept, <b>${p.cut} cut</b>.`;
  const second = p.kept === N_CTX
    ? `Encoder (${s.model}): <b>${fmtMs(fullMs)}</b>, of which the stem ${fmtMs(COST[s.model].stem)}.`
    : `Encoder (${s.model}): ${fmtMs(fullMs)} → <b>${fmtMs(nowMs)}</b>, ${num(speedup(s.model, p.kept), 1)}× faster; the stem's ${fmtMs(COST[s.model].stem)} is not reduced.`;
  return `<p>${first}</p><p>${second}</p>`;
}

// ---- controls ---------------------------------------------------------------

export function paramLabel(s: State): { text: string; value: string; min: number; max: number; step: number; current: number; valuetext: string } {
  if (s.strategy === "percent") {
    return { text: "Padding kept", value: `${s.pct}%`, ...PCT, current: s.pct, valuetext: `${s.pct} percent of the padding kept` };
  }
  return { text: "Margin k", value: `${s.k}`, ...K, current: s.k, valuetext: `${plural(s.k, "position")} kept on each side of the cut` };
}

export const clipText = (c: number) => `${num(c, c % 1 ? 1 : 0)} s`;
export const clipValuetext = (c: number) => `${num(c, c % 1 ? 1 : 0)} ${c === 1 ? "second" : "seconds"}`;

export function render(props: Props = {}): string {
  const s = initial(props);
  const p = planOf(s);
  const pl = paramLabel(s);
  const caption = typeof props.caption === "string" ? props.caption : "";
  const btn = (name: string, value: string, label: string, on: boolean) =>
    `<button type="button" name="${name}" value="${value}" aria-pressed="${on}" disabled>${esc(label)}</button>`;
  return `<figure class="padprn" data-cut="${p.kept < N_CTX}" data-model="${s.model}" data-strategy="${s.strategy}" data-clip="${s.clip}" data-k="${s.k}" data-pct="${s.pct}">
<form class="padprn-controls" autocomplete="off">
<div class="padprn-row" role="group" aria-label="Model">${MODELS.map((m) => btn("model", m, m, m === s.model)).join("")}</div>
<div class="padprn-row" role="group" aria-label="Strategy">${(["none", "fixed", "percent"] as Strategy[]).map((t) => btn("strategy", t, STRAT_LABEL[t], t === s.strategy)).join("")}</div>
<div class="padprn-sliders">
<label class="padprn-slider"><span>Clip length <output name="clip">${clipText(s.clip)}</output></span><input type="range" name="clip" min="${CLIP.min}" max="${CLIP.max}" step="${CLIP.step}" value="${s.clip}" aria-valuetext="${clipValuetext(s.clip)}" disabled></label>
<label class="padprn-slider"><span><span data-part="ptext">${pl.text}</span> <output name="param">${pl.value}</output></span><input type="range" name="param" min="${pl.min}" max="${pl.max}" step="${pl.step}" value="${pl.current}" aria-valuetext="${esc(pl.valuetext)}" disabled></label>
</div>
</form>
<div class="padprn-stripbox" data-part="strip">${strip(p)}</div>
<ul class="padprn-legend"><li><span class="padprn-sw padprn-sw-content"></span>content</li><li><span class="padprn-sw padprn-sw-kept"></span>padding kept</li><li class="padprn-ifcut"><span class="padprn-sw padprn-sw-cut"></span>padding cut</li></ul>
<div class="padprn-plot" data-part="chart">${chart(s, p)}</div>
<ul class="padprn-legend"><li><span class="padprn-sw padprn-sw-pt"></span>measured median, bar: range over runs</li><li><span class="padprn-sw padprn-sw-full"></span>full window</li><li class="padprn-ifcut"><span class="padprn-sw padprn-sw-now"></span>after pruning</li></ul>
<div class="padprn-readout" data-part="readout" aria-live="polite">${readout(s, p)}</div>
${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}
</figure>`;
}

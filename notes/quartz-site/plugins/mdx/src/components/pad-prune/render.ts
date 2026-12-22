// Markup for the padding-pruning figure, a static figure. One panel per
// strategy (fixed margin k = 50, percent kept p = 0.2): the 1500-position
// encoder window of four clip lengths (content, kept padding, cut), and the
// encoder speedup over the full window for every clip length from 1 to 30 s
// and each model, read off the measured cost curves with model.ts.

import { esc, num } from "../../shared/format";
import { COST, MODELS, N_CTX, plan, speedup, type ModelName, type Plan, type Strategy } from "./model";

export interface Props {
  caption?: unknown;
}

export interface Panel {
  strategy: Exclude<Strategy, "none">;
  /** k in positions for "fixed", the kept fraction p for "percent". */
  param: number;
  title: string;
}

/** The two strategies at the parameters the prose uses. */
export const PANELS: Panel[] = [
  { strategy: "fixed", param: 50, title: "Fixed margin, k = 50" },
  { strategy: "percent", param: 0.2, title: "Percent kept, p = 0.2" },
];

/** Clip lengths drawn as windows. */
export const STRIP_CLIPS = [5, 10, 20, 29];
/** Clip lengths of the speedup curves: 1 to 30 s in half seconds. */
export const CLIPS = Array.from({ length: 59 }, (_, i) => 1 + i / 2);

const MODEL_CLASS: Record<ModelName, string> = { tiny: "padprn-m0", base: "padprn-m1", small: "padprn-m2" };

export const W = 300;
// The window strips.
const ST = { top: 4, row: 22, h: 13, label: 30, x0: 36, x1: 228 };
// The speedup chart below them.
const CH = { top: 122, bottom: 272, left: 36, right: 292 };
export const H = 312;

const sxStrip = (pos: number) => ST.x0 + (pos / N_CTX) * (ST.x1 - ST.x0);
const f1 = (v: number) => v.toFixed(1);

export function strips(panel: Panel): string {
  const out: string[] = [];
  STRIP_CLIPS.forEach((clip, i) => {
    const p = plan(clip, panel.strategy, panel.param);
    const y = ST.top + i * ST.row;
    const rect = (cls: string, a: number, b: number) =>
      b > a ? `<rect class="${cls}" x="${f1(sxStrip(a))}" y="${y}" width="${f1(sxStrip(b) - sxStrip(a))}" height="${ST.h}"/>` : "";
    const a1 = p.content;
    const a2 = a1 + p.keepAfter;
    const a3 = a2 + p.cut;
    out.push(
      rect("padprn-content", 0, a1),
      rect("padprn-kept", a1, a2),
      rect("padprn-cut", a2, a3),
      rect("padprn-kept", a3, N_CTX),
      `<rect class="padprn-frame" x="${ST.x0}" y="${y}" width="${ST.x1 - ST.x0}" height="${ST.h}"/>`,
      `<text class="padprn-tick" x="${ST.label}" y="${y + 10.5}" text-anchor="end">${clip} s</text>`,
      `<text class="padprn-tick" x="${ST.x1 + 6}" y="${y + 10.5}">${p.applied ? `${p.kept} kept` : "not pruned"}</text>`,
    );
  });
  return out.join("");
}

export function yMax(): number {
  let top = 0;
  for (const panel of PANELS) for (const model of MODELS) for (const c of CLIPS) top = Math.max(top, curvePoint(panel, model, c));
  return Math.ceil(top / 4) * 4;
}

export function curvePoint(panel: Panel, model: ModelName, clip: number): number {
  return speedup(model, plan(clip, panel.strategy, panel.param).kept);
}

export function chart(panel: Panel, top = yMax()): string {
  const x = (clip: number) => CH.left + 4 + ((clip - 1) / 29) * (CH.right - CH.left - 8);
  const y = (s: number) => CH.bottom - (s / top) * (CH.bottom - CH.top);
  const out: string[] = [];
  out.push(`<text class="padprn-axis" x="${CH.left}" y="${CH.top - 8}">encoder speedup</text>`);
  for (let v = 0; v <= top; v += 4) {
    const yy = f1(y(v));
    out.push(`<line class="padprn-grid" x1="${CH.left}" x2="${CH.right}" y1="${yy}" y2="${yy}"/>`);
    out.push(`<text class="padprn-tick" x="${CH.left - 6}" y="${f1(y(v) + 4)}" text-anchor="end">${v}×</text>`);
  }
  out.push(`<line class="padprn-one" x1="${CH.left}" x2="${CH.right}" y1="${f1(y(1))}" y2="${f1(y(1))}"/>`);
  for (const c of [1, 10, 20, 30]) out.push(`<text class="padprn-tick" x="${f1(x(c))}" y="${CH.bottom + 17}" text-anchor="middle">${c}</text>`);
  out.push(`<text class="padprn-axis" x="${(CH.left + CH.right) / 2}" y="${H - 4}" text-anchor="middle">clip length (s)</text>`);
  for (const model of MODELS) {
    const d = CLIPS.map((c, i) => `${i ? "L" : "M"}${f1(x(c))} ${f1(y(curvePoint(panel, model, c)))}`).join("");
    out.push(`<path class="padprn-line ${MODEL_CLASS[model]}" d="${d}"/>`);
  }
  return out.join("");
}

export function panelLabel(panel: Panel): string {
  const parts = STRIP_CLIPS.map((c) => {
    const p = plan(c, panel.strategy, panel.param);
    return p.applied ? `a ${c} s clip keeps ${p.kept} of 1500 positions` : `a ${c} s clip is not pruned`;
  });
  const sp = (c: number) => MODELS.map((m) => `${m} ${num(curvePoint(panel, m, c), 1)}×`).join(", ");
  return `${panel.title}: ${parts.join("; ")}. Encoder speedup at 5 s: ${sp(5)}; at 20 s: ${sp(20)}.`;
}

export function panelSvg(panel: Panel, top = yMax()): string {
  return `<svg viewBox="0 0 ${W} ${H}" class="padprn-chart" role="img" aria-label="${esc(panelLabel(panel))}">${strips(panel)}${chart(panel, top)}</svg>`;
}

/** Plans for the strips, exported for the tests. */
export const stripPlans = (panel: Panel): Plan[] => STRIP_CLIPS.map((c) => plan(c, panel.strategy, panel.param));

export function render(props: Props = {}): string {
  const caption = typeof props.caption === "string" ? props.caption : "";
  const top = yMax();
  const panels = PANELS.map(
    (p) => `<div class="padprn-panel"><p class="padprn-title">${esc(p.title)}</p>${panelSvg(p, top)}</div>`,
  ).join("");
  const models = MODELS.map((m) => `<li><span class="padprn-sw padprn-sw-line ${MODEL_CLASS[m]}"></span>${m} (${COST[m].layers} layers, d = ${COST[m].d})</li>`).join("");
  return `<figure class="padprn">
<ul class="padprn-legend"><li><span class="padprn-sw padprn-sw-content"></span>content</li><li><span class="padprn-sw padprn-sw-kept"></span>padding kept</li><li><span class="padprn-sw padprn-sw-cut"></span>padding cut</li></ul>
<div class="padprn-panels">${panels}</div>
<ul class="padprn-legend">${models}</ul>
${caption ? `<figcaption>${esc(caption)}</figcaption>` : ""}
</figure>`;
}

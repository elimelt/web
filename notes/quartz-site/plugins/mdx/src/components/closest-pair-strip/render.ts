// Markup for the closest-pair figure. The build renders a seeded scatter with
// its top-level divide, so the page shows a finished figure before the script
// runs; the client redraws from the same functions as the reader edits points.

import { esc } from "../../shared/format";
import { mulberry32 } from "../../shared/random";
import { closestPair, MAX_POINTS, scatter, XMAX, YMAX, type Pt, type Result } from "./model";

export const W = 640;
export const PAD = 10;
export const S = (W - 2 * PAD) / XMAX;
export const H = 2 * PAD + YMAX * S;
export const px = (x: number): number => PAD + x * S;
export const py = (y: number): number => PAD + (YMAX - y) * S;
export const fromPx = (X: number, Y: number): { x: number; y: number } => ({ x: (X - PAD) / S, y: YMAX - (Y - PAD) / S });

export const DEFAULT_N = 12;
/** A seeded scatter: half uniform over the plane, half within 7 of its middle, so the strip is busy. */
export function initialPoints(seed: number): Pt[] {
  const rand = mulberry32(seed);
  const wide = scatter(DEFAULT_N / 2, rand);
  const near = scatter(DEFAULT_N / 2, rand, wide.length + 1).map((p) => ({ ...p, x: Math.round((XMAX / 2 - 7 + (p.x / XMAX) * 14) * 10) / 10 }));
  return [...wide, ...near];
}

const f1 = (v: number): string => (Number.isFinite(v) ? v.toFixed(1) : "∞");

/** The strip point shown by default: the first with the most comparisons. */
export function defaultSelection(res: Result): number | null {
  if (!res.top || !res.top.strip.length) return null;
  let best = res.top.strip[0];
  for (const s of res.top.strip) if (s.partners.length > best.partners.length) best = s;
  return best.p.id;
}

const line = (cls: string, a: Pt, b: Pt): string =>
  `<line class="${cls}" x1="${px(a.x)}" y1="${py(a.y)}" x2="${px(b.x)}" y2="${py(b.y)}"/>`;

export function svg(points: Pt[], res: Result, selected: number | null, disabled: boolean, clip: string): string {
  const parts: string[] = [];
  const x0 = px(0);
  const x1 = px(XMAX);
  const y0 = py(YMAX);
  const y1 = py(0);
  parts.push(
    `<defs><clipPath id="${clip}"><rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}"/></clipPath></defs>`,
    `<rect class="closest-pair-strip-plane" x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}"/>`,
  );
  const top = res.top;
  const stripIds = new Map<number, number>();
  const g: string[] = [];
  if (top) {
    const d = top.delta;
    const sx0 = Number.isFinite(d) ? px(top.L - d) : x0;
    const sx1 = Number.isFinite(d) ? px(top.L + d) : x1;
    g.push(`<rect class="closest-pair-strip-band" x="${sx0}" y="${y0}" width="${sx1 - sx0}" height="${y1 - y0}"/>`);
    top.strip.forEach((s, i) => stripIds.set(s.p.id, i));
    const sel = selected !== null ? top.strip.find((s) => s.p.id === selected) : undefined;
    if (sel && Number.isFinite(d)) {
      // The 2 delta by delta box above the selected point, in delta/2 squares:
      // each square holds at most one point of its own side.
      const h = d / 2;
      for (let r = 0; r < 2; r++)
        for (let c = 0; c < 4; c++) {
          const xa = px(top.L - d + c * h);
          const ya = py(sel.p.y + (r + 1) * h);
          g.push(`<rect class="closest-pair-strip-cell" x="${xa}" y="${ya}" width="${h * S}" height="${h * S}"/>`);
        }
    }
    g.push(`<line class="closest-pair-strip-L" x1="${px(top.L)}" x2="${px(top.L)}" y1="${y0}" y2="${y1}"/>`);
    for (const s of top.strip) for (const q of s.partners) g.push(line(`closest-pair-strip-cmp${sel && sel.p.id === s.p.id ? " closest-pair-strip-cmp-sel" : ""}`, s.p, q));
    if (top.bestLeft) g.push(line("closest-pair-strip-side", top.bestLeft.a, top.bestLeft.b));
    if (top.bestRight) g.push(line("closest-pair-strip-side", top.bestRight.a, top.bestRight.b));
  }
  if (res.best) g.push(line("closest-pair-strip-best", res.best.a, res.best.b));
  parts.push(`<g clip-path="url(#${clip})">${g.join("")}</g>`);
  if (top) parts.push(`<text class="closest-pair-strip-tag" x="${px(top.L) + 4}" y="${y0 + 14}">L</text>`);

  const left = new Set(top ? top.left.map((p) => p.id) : []);
  for (const p of points) {
    const si = stripIds.get(p.id);
    const s = si !== undefined ? top!.strip[si] : undefined;
    const side = !top ? "" : left.has(p.id) ? " closest-pair-strip-left" : " closest-pair-strip-right";
    const cls = `closest-pair-strip-pt${side}${s ? " closest-pair-strip-instrip" : ""}${selected === p.id ? " closest-pair-strip-sel" : ""}`;
    const label = `Point at (${p.x.toFixed(1)}, ${p.y.toFixed(1)})${s ? `, in the strip, compared with ${s.partners.length} later point${s.partners.length === 1 ? "" : "s"}` : ""}. Arrow keys move it, Delete removes it.`;
    parts.push(
      `<g class="${cls}" data-id="${p.id}" tabindex="${disabled ? -1 : 0}" role="button" aria-label="${esc(label)}"${disabled ? ` aria-disabled="true"` : ""}>`,
      `<circle class="closest-pair-strip-hit" cx="${px(p.x)}" cy="${py(p.y)}" r="12"/>`,
      `<circle class="closest-pair-strip-dot" cx="${px(p.x)}" cy="${py(p.y)}" r="5"/>`,
      s ? `<text class="closest-pair-strip-count" x="${px(p.x) + 8}" y="${py(p.y) - 7}">${s.partners.length}</text>` : "",
      `</g>`,
    );
  }
  const label = `${points.length} points in the plane with the top-level dividing line, the strip of half-width delta, and the comparisons made in it.`;
  return `<svg class="closest-pair-strip-svg" viewBox="0 0 ${W} ${H}" role="group" aria-label="${label}">${parts.join("")}</svg>`;
}

export function readout(points: Pt[], res: Result): string {
  const n = points.length;
  if (n < 4 || !res.top) {
    return `<p>${n} point${n === 1 ? "" : "s"}. With fewer than 4 points the algorithm compares every pair; add points to see a divide.</p>`;
  }
  const t = res.top;
  const most = t.strip.reduce((m, s) => Math.max(m, s.partners.length), 0);
  const found = t.cross ? `a pair across L at distance ${f1(t.cross.d)}, found in the strip` : `the pair at δ, from the ${res.top.bestLeft && res.top.bestLeft.d === t.delta ? "left" : "right"} half; the strip found nothing closer`;
  return [
    `<p><strong>Top level.</strong> L splits ${t.left.length} | ${t.right.length}. Left minimum ${f1(t.bestLeft?.d ?? Infinity)}, right minimum ${f1(t.bestRight?.d ?? Infinity)}, so δ = ${f1(t.delta)}. The strip holds ${t.strip.length} point${t.strip.length === 1 ? "" : "s"}, and the most later points any of them is compared with is <strong>${most}</strong> (bound: 7). Closest: ${found}.</p>`,
    `<p><strong>Whole recursion.</strong> At most <strong>${res.maxPerPoint}</strong> comparisons for any strip point at any level; ${res.comparisons} distances computed in all, against ${(n * (n - 1)) / 2} for all pairs.</p>`,
  ].join("");
}

export interface Props {
  seed?: number;
}

export function render(props: Props = {}): string {
  const seed = typeof props.seed === "number" ? props.seed : 9;
  const points = initialPoints(seed);
  const res = closestPair(points);
  const sel = defaultSelection(res);
  return [
    `<figure class="closest-pair-strip" data-seed="${seed}">`,
    `<div class="closest-pair-strip-plot" data-part="plot">${svg(points, res, sel, true, `closest-pair-strip-clip-${seed}`)}</div>`,
    `<div class="closest-pair-strip-readout" data-part="readout" aria-live="polite">${readout(points, res)}</div>`,
    `<div class="closest-pair-strip-actions"><button type="button" name="add" disabled>Add a point</button><button type="button" name="scatter" disabled>New scatter</button><button type="button" name="clear" disabled>Clear</button><span class="closest-pair-strip-hint">Click the plane to add a point (up to ${MAX_POINTS}), drag a point to move it, click a strip point to see its comparisons. A focused point moves with the arrow keys (Shift for larger steps); Delete removes it.</span></div>`,
    `<figcaption>Divide-and-conquer closest pair, run in the browser on the points shown. Blue points are left of L and green points right of it; the shaded band is the strip of points within δ of L. Each strip point is labelled with the number of later points, in y order, it is compared with; the squares of side δ/2 above the selected point each hold at most one point of their side. The red segment is the closest pair, and the dashed ones are the closest pairs within each half.</figcaption>`,
    `</figure>`,
  ].join("");
}

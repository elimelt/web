import { CORE } from "../look-ahead/model.ts";
import { data } from "../look-ahead/render.ts";

const W = 460;
const H = 300;
const BOX = { left: 34, right: 80, top: 12, bottom: 44 };
export const x = (ahead: number) => BOX.left + (Math.log2(ahead) / 12) * (W - BOX.left - BOX.right);
export const y = (share: number) => H - BOX.bottom - (share / 1.4) * (H - BOX.top - BOX.bottom);
const f = (n: number) => n.toFixed(1);

/** Time per element as a share of the time without a prefetch. */
export function curve(work: string): [number, number][] {
  const { points } = data.timed[work];
  return points.slice(1).map((p) => [p.ahead, p.ns / points[0].ns]);
}

/** The first distance to try: how many cached elements one miss lasts. */
export const rule = (work: string) => Math.ceil(CORE.missNs / data.timed[work].cached);

/** The curve's height between two timed distances, on the drawing's scale. */
export function between(points: [number, number][], ahead: number): number {
  const k = points.findIndex(([d]) => d >= ahead);
  const [d1, v1] = points[k];
  if (d1 === ahead) return v1;
  const [d0, v0] = points[k - 1];
  return v0 + ((v1 - v0) * Math.log2(ahead / d0)) / Math.log2(d1 / d0);
}

/** Where a ring's number stands, clear of the curves. */
const BESIDE: Record<string, [number, number]> = { 0: [0, -10], 4: [0, -10], 16: [0, 19], 64: [-4, 19] };
const LABEL: Record<string, number> = { 0: -4, 4: 0, 64: 0, 16: 8 };

export function render(): string {
  const grid = [0, 0.5, 1].map((v) => `<line class="ds-grid" x1="${BOX.left}" x2="${W - BOX.right}" y1="${f(y(v))}" y2="${f(y(v))}"/><text class="ds-tick" x="${BOX.left - 6}" y="${f(y(v) + 4)}" text-anchor="end">${v === 1 ? "1×" : v || "0"}</text>`).join("");
  const ticks = [1, 4, 16, 64, 256, 1024, 4096].map((d) => `<text class="ds-tick" x="${f(x(d))}" y="${H - BOX.bottom + 17}" text-anchor="middle">${d}</text>`).join("");
  const lines = Object.keys(data.timed)
    .map((work) => {
      const points = curve(work);
      const [d, v] = points[points.length - 1];
      return `<path class="ds-line" fill="none" d="M${points.map(([a, s]) => `${f(x(a))} ${f(y(s))}`).join("L")}"/>
${points.map(([a, s]) => `<circle class="ds-dot" cx="${f(x(a))}" cy="${f(y(s))}" r="2"/>`).join("")}
<text class="ds-name" x="${f(x(d) + 8)}" y="${f(y(v) + 4 + LABEL[work])}">${work === "0" ? "no work" : `${work} rounds`}</text>`;
    })
    .join("");
  const marks = Object.keys(data.timed)
    .map((work) => {
      const at = rule(work);
      const [cx, cy] = [x(at), y(between(curve(work), at))];
      return `<circle class="ds-rule" cx="${f(cx)}" cy="${f(cy)}" r="5"/><text class="ds-at" x="${f(cx + BESIDE[work][0])}" y="${f(cy + BESIDE[work][1])}" text-anchor="middle">${at}</text>`;
    })
    .join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Time per element against prefetch distance for four amounts of work, each as a share of its own time without a prefetch">${grid}${ticks}<text class="ds-tick" x="${f((BOX.left + W - BOX.right) / 2)}" y="${H - 8}" text-anchor="middle">elements ahead</text>${lines}${marks}</svg>
<p class="ds-caption">Time per element, as a share of the same loop’s time without a prefetch. <span class="ds-key">Rings: one miss, divided by the time per cached element.</span></p>`;
}

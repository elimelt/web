import { SHAPES, standardNormal } from "./model.ts";

const W = 170;
const TOP = 6;
const BASE = 74;
const r = (x: number) => Number(x.toFixed(1));

/** The drawing beside an entry, and the setting it is drawn for. */
export function render(of: string): string {
  const s = SHAPES[of];
  if (!s) throw new Error(`no shape for ${of}`);
  const half = s.steps ? 0.5 : 0;
  const x = (v: number) => 4 + ((v - s.from + half) / (s.to - s.from + 2 * half)) * (W - 8);
  // Points for a curve: also just before and after a jump.
  const jumps = of === "uniform" ? [2, 5] : of === "pareto" ? [1] : [];
  const points = Array.from({ length: 141 }, (_, i) => s.from + ((s.to - s.from) * i) / 140)
    .concat(jumps.flatMap((j) => [j - 1e-6, j, j + 1e-6]))
    .sort((a, b) => a - b);
  const whole = Array.from({ length: s.to - s.from + 1 }, (_, i) => s.from + i);
  const values = (s.steps ? whole : points).map(s.f);
  const top = Math.max(...values, s.normal ? standardNormal(0) : 0);
  const y = (v: number) => BASE - (v / top) * (BASE - TOP);
  const path = (f: (v: number) => number, over: number[]) => over.map((v, i) => `${i ? "L" : "M"}${r(x(v))} ${r(y(f(v)))}`).join("");

  let mark = "";
  if (s.steps) {
    const w = Math.min(16, ((W - 8) / whole.length) * 0.72);
    mark = whole
      .filter((k) => s.f(k) > 0)
      .map((k) => `<rect x="${r(x(k) - w / 2)}" y="${r(y(s.f(k)))}" width="${r(w)}" height="${r(BASE - y(s.f(k)))}"/>`)
      .join("");
    mark = `<g class="dl-col">${mark}</g>`;
  } else {
    const line = path(s.f, points);
    mark = `<path class="dl-area" d="${line}L${r(x(s.to))} ${BASE}L${r(x(s.from))} ${BASE}Z"/><path class="dl-line" d="${line}"/>`;
  }
  const behind = s.normal ? `<path class="dl-normal" d="${path(standardNormal, points)}"/>` : "";
  const ticks = s.ticks.map((t) => `<text x="${r(x(t))}" y="104"${x(t) < 8 ? ' text-anchor="start"' : x(t) > W - 8 ? ' text-anchor="end"' : ""}>${String(t).replace("-", "−")}</text>`).join("");
  const spread =
    s.mean === undefined || s.sd === undefined
      ? ""
      : `<path class="dl-sd" d="M${r(Math.max(0, x(s.mean - s.sd)))} 86H${r(x(s.mean + s.sd))}"/><path class="dl-mean" d="M${r(x(s.mean))} 77l5 9h-10z"/>`;
  return `<svg viewBox="0 0 ${W} 108" aria-hidden="true">${behind}${mark}<path class="dl-axis" d="M0 ${BASE}H${W}"/>${spread}<g class="dl-ticks">${ticks}</g></svg><p>${s.at}</p>`;
}

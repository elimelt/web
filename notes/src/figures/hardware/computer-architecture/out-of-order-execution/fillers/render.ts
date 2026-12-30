// Five recorded curves under one axis: how long an iteration of the two-load
// loop takes against the number of fillers between the loads (ooo-lab/summary.json,
// the second pass, the only one that has all five).

export interface Curve {
  points: number[][]; // [fillers, median ns, min, max]
  first_n_above: number;
}
export const ROWS = [
  { id: "dep", filler: "waiting additions", out: "scheduler full" },
  { id: "store", filler: "stores", out: "store queue full" },
  { id: "load", filler: "loads", out: "load queue full" },
  { id: "add", filler: "additions", out: "no free registers" },
  { id: "nop", filler: "no-ops", out: "reorder buffer full" },
];
export const X_MAX = 560;
const Y = [170, 550]; // ns, the same in every row

export function svg(curves: Record<string, Curve>, width: number, kind: string): string {
  const narrow = width < 500;
  const left = 34;
  const row = narrow ? 92 : 88;
  const top = 24; // the words above each curve
  const x = (n: number) => +(left + (n / X_MAX) * (width - left - 6)).toFixed(1);
  const body = ROWS.map((r, i) => {
    const c = curves[r.id];
    const base = i * row + row - 6;
    const y = (ns: number) => +(base - ((ns - Y[0]) / (Y[1] - Y[0])) * (row - top - 6)).toFixed(1);
    const line = c.points.filter(([n]) => n <= X_MAX).map(([n, ns]) => `${x(n)},${y(ns)}`);
    const at = x(c.first_n_above);
    const right = c.first_n_above > X_MAX / 2;
    // On a phone the words sit over the step, as far as the edges allow.
    const words = narrow ? `x="${Math.min(Math.max(at, 108), width - 96)}" text-anchor="middle"` : `x="${right ? at - 6 : at + 6}"${right ? ' text-anchor="end"' : ""}`;
    return `<g>
<line class="fl-grid" x1="${left}" x2="${width}" y1="${y(200)}" y2="${y(200)}"/><line class="fl-grid" x1="${left}" x2="${width}" y1="${y(400)}" y2="${y(400)}"/>
<text class="fl-y" font-size="11" text-anchor="end" x="${left - 5}" y="${y(200) + 4}">200</text><text class="fl-y" font-size="11" text-anchor="end" x="${left - 5}" y="${y(400) + 4}">400</text>
<polyline class="fl-line" fill="none" stroke="currentColor" stroke-width="1.8" points="${line.join(" ")}"/>
<line class="fl-step" stroke-dasharray="3 3" x1="${at}" x2="${at}" y1="${i * row + top - 6}" y2="${base}"/>
<text class="fl-name" ${words} y="${i * row + top - 8}"><tspan class="fl-n">${c.first_n_above}</tspan> ${r.filler}: <tspan class="fl-out">${r.out}</tspan></text></g>`;
  }).join("");
  const h = ROWS.length * row;
  const ticks = [0, 100, 200, 300, 400, 500].map((n) => `<text class="fl-x" font-size="12" text-anchor="middle" x="${x(n)}" y="${h + 14}">${n}</text>`).join("");
  return `<svg class="${kind}" font-size="${narrow ? 12 : 13}" viewBox="0 0 ${width} ${h + 36}" role="img" aria-label="${ROWS.map((r) => `${r.filler}: time per iteration doubles at ${curves[r.id].first_n_above}, ${r.out}`).join("; ")}">${body}${ticks}<text class="fl-x" font-size="12" text-anchor="middle" x="${(left + width) / 2}" y="${h + 32}">fillers between the two loads</text></svg>`;
}

// How much longer or shorter jobs take with copies, against how long a slow
// spell lasts. spells.json is the output of straggler-lab/spells.py.

import data from "./spells.json" with { type: "json" };

export const LOADS = [...new Set(data.rows.map((r) => r.load))];
export const SPELLS = [...new Set(data.rows.map((r) => r.spell))];
export const START = 0.5;
const LINES = [
  { policy: "backup", cls: "sp-backup", words: ["copy all that", "still run"] },
  { policy: "rule", cls: "sp-rule", words: ["the rule", "as printed"] },
  { policy: "idle", cls: "sp-idle", words: ["the rule, on", "idle machines"] },
];
/** Share of the machines' speed that is left after 8% of the time at a fifth. */
const SPEED = 1 - 0.08 * 0.8;
export const busy = (load: number): string => `${Math.round((100 * load) / SPEED)}%`;
const LO = 0.76;
/** Longer than this is written out instead of drawn. */
const HI = 1.6;
const f = (x: number): string => x.toFixed(1);

interface Look { w: number; h: number; x0: number; x1: number; y0: number; y1: number }
const WIDE: Look = { w: 640, h: 312, x0: 48, x1: 530, y0: 268, y1: 40 };
const NARROW: Look = { w: 344, h: 334, x0: 42, x1: 258, y0: 290, y1: 40 };

export const at = (load: number, policy: string) => data.rows.filter((r) => r.load === load && r.policy === policy);
export const change = (ratio: number): string => {
  const p = Math.round(100 * (ratio - 1));
  return p === 0 ? "the same" : `${Math.abs(p)}% ${p > 0 ? "longer" : "shorter"}`;
};

const fits = (load: number, policy: string): boolean => at(load, policy).every((r) => r.ratio <= HI);
/** "4 to 6 times" for the lengths that a line off the chart covers. */
export const timesAsLong = (load: number, policy: string): string => {
  const rs = at(load, policy).map((r) => r.ratio);
  return `${Math.floor(Math.min(...rs))} to ${Math.floor(Math.max(...rs))} times as long`;
};

/** Pushes labels apart until none is closer than its own height. */
export function spread(ys: { y: number; tall: number }[]): number[] {
  const order = ys.map((_, i) => i).sort((a, b) => ys[a].y - ys[b].y);
  const out = ys.map((v) => v.y);
  for (let pass = 0; pass < 50; pass++)
    for (let n = 1; n < order.length; n++) {
      const [a, b] = [order[n - 1], order[n]];
      const need = (ys[a].tall + ys[b].tall) / 2 + 3 - (out[b] - out[a]);
      if (need > 0) [out[a], out[b]] = [out[a] - need / 2, out[b] + need / 2];
    }
  return out;
}

function svg(k: Look, load: number): string {
  const x = (i: number) => k.x0 + 14 + (i * (k.x1 - k.x0 - 22)) / (SPELLS.length - 1);
  const y = (r: number) => k.y0 - ((r - LO) / (HI - LO)) * (k.y0 - k.y1);
  const grid = [0.8, 1, 1.2, 1.4, 1.6]
    .map((r) => `<path class="${r === 1 ? "sp-one" : "sp-grid"}" d="M${k.x0} ${f(y(r))}H${k.x1}"/><text x="${k.x0 - 6}" y="${f(y(r) + 4)}" text-anchor="end">${r === 1 ? "0" : r > 1 ? `+${Math.round(100 * r - 100)}%` : `−${Math.round(100 - 100 * r)}%`}</text>`)
    .join("");
  const ticks = SPELLS.map((s, i) => `<text x="${f(x(i))}" y="${k.y0 + 16}" text-anchor="middle">${s === 0.5 ? "½" : s}</text>`).join("");
  const drawn = LINES.filter((l) => fits(load, l.policy));
  const off = LINES.find((l) => !drawn.includes(l));
  const ends = spread(drawn.map((l) => ({ y: y(at(load, l.policy).at(-1)!.ratio), tall: 14 * l.words.length })));
  const lines = drawn.map((l, n) => {
    const rows = at(load, l.policy);
    const pts = rows.map((r, i) => `${f(x(i))} ${f(y(r.ratio))}`);
    const errs = rows.map((r, i) => `<path class="sp-err" d="M${f(x(i))} ${f(y(r.ratio - 2 * r.se))}V${f(y(r.ratio + 2 * r.se))}"/>`).join("");
    const top = ends[n] - 7 * (l.words.length - 1) + 4;
    return `<g class="${l.cls}">${errs}<path class="sp-path" d="M${pts.join("L")}"/>${rows.map((r, i) => `<circle cx="${f(x(i))}" cy="${f(y(r.ratio))}" r="3.6"/>`).join("")}${l.words.map((w, i) => `<text x="${k.x1 + 4}" y="${f(top + 14 * i)}">${w}</text>`).join("")}</g>`;
  }).join("");
  const label = LINES.map((l) => `${l.words.join(" ")}: ${at(load, l.policy).map((r) => `${r.spell} ${change(r.ratio)}`).join(", ")}`).join("; ");
  return `<svg class="sp-${k.w > 400 ? "wide" : "narrow"}" viewBox="0 0 ${k.w} ${k.h}" role="img" aria-label="Job time against no copies, by length of a slow spell. ${label}">
${grid}<text class="sp-side" x="${k.x0 + 6}" y="${k.y1 - 10}">jobs take more time than without copies</text><text class="sp-side" x="${k.x0 + 6}" y="${f(y(0.8) - 5)}">jobs take less time</text>
${off ? `<g class="${off.cls}" text-anchor="end"><text x="${k.x1}" y="${k.y1 + 17}">${off.words.join(" ")}:</text><text x="${k.x1}" y="${k.y1 + 32}">${timesAsLong(load, off.policy)}</text></g>` : ""}
${lines}${ticks}<text x="${f((k.x0 + k.x1) / 2)}" y="${k.y0 + 36}" text-anchor="middle">length of a slow spell, in task times</text></svg>`;
}

export const drawing = (load: number): string => svg(WIDE, load) + svg(NARROW, load);

export function render(): string {
  const chips = LOADS.map((l) => `<label><input type="radio" name="spells-load" value="${l}"${l === START ? " checked" : ""} disabled> ${busy(l)}</label>`).join("");
  return `<fieldset><legend>Machines busy, without copies</legend>${chips}</fieldset><div data-part="drawing">${drawing(START)}</div>`;
}

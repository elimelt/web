// A map of base rate against false positive rate, both logarithmic, with lines
// of equal precision, and the alerts per day of the rates that are set.
import { CASES, RANGE, START, fprFor, outcome, same, type Rates } from "./model.ts";

const W = 380, H = 300, BOX = { left: 52, right: 366, top: 34, bottom: 258 };
const [X0, X1] = RANGE.base, [Y0, Y1] = RANGE.fpr;
const x = (base: number): number => BOX.left + ((Math.log10(base) - X0) / (X1 - X0)) * (BOX.right - BOX.left);
const y = (fpr: number): number => BOX.bottom - ((Math.log10(fpr) - Y0) / (Y1 - Y0)) * (BOX.bottom - BOX.top);
const f1 = (v: number): string => v.toFixed(1);

const round = (v: number, digits = 2): string => Number(v.toPrecision(digits)).toLocaleString("en-US", { maximumFractionDigits: 12 });
export const percent = (v: number): string => (v > 0.99 && v < 1 ? `${(Math.floor(v * 1000) / 10).toFixed(1)}%` : `${round(v * 100)}%`);
export const oneIn = (v: number): string => `1 in ${round(1 / v)}`;

/** A count per day in the unit in which it is at least one. */
export function often(perDay: number): string {
  if (perDay >= 0.95) return `${round(perDay, perDay >= 10 ? 3 : 2)} a day`;
  const year = perDay * 365;
  if (year >= 0.95) return `${round(year)} a year`;
  return `1 in ${round(1 / year)} years`;
}

const LINES = [0.001, 0.01, 0.1, 0.5, 0.9];

/** Where a line of equal precision enters and leaves the box. */
function line(precision: number, recall: number): { d: string; end: [number, number] } | null {
  const points: [number, number][] = [];
  for (let e = X0; e <= X1 + 1e-9; e += 0.02) {
    const fpr = fprFor(precision, 10 ** e, recall);
    if (fpr >= 10 ** Y0 && fpr <= 10 ** Y1) points.push([x(10 ** e), y(fpr)]);
  }
  if (points.length < 2) return null;
  const [a, b] = [points[0], points.at(-1)!];
  return { d: `M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}`, end: b };
}

export function linesHtml(recall: number): string {
  const half = line(0.5, recall);
  const area = half ? `<path class="rp-half" d="${half.d}${half.end[1] > BOX.top + 1 ? "" : `H${BOX.right}`}V${BOX.bottom}H${half.d.slice(1).split(" ")[0]}Z"/>` : "";
  return area + LINES.map((p) => {
    const l = line(p, recall);
    if (!l) return "";
    const top = l.end[1] < BOX.top + 6;
    return `<path class="rp-line" d="${l.d}"/><text class="rp-pct" x="${f1(top ? l.end[0] : BOX.right - 3)}" y="${f1(top ? BOX.top - 5 : l.end[1] + 24)}" text-anchor="${top ? "middle" : "end"}">${percent(p)}</text>`;
  }).join("");
}

export function pointHtml(r: Rates): string {
  return `<circle class="rp-now" cx="${f1(x(r.base))}" cy="${f1(y(r.fpr))}" r="6"/>`;
}

/** Offsets that keep the four labels apart. */
const PLACE: Record<string, [number, number, string]> = {
  axelsson: [0, 18, "middle"],
  "hopper-test": [9, 4, "start"],
  "hopper-real": [-2, -10, "middle"],
  mail: [2, 18, "middle"],
};

function map(): string {
  const xs = [-8, -6, -4, -2].map((e) => `<path class="rp-tick" d="M${f1(x(10 ** e))} ${BOX.bottom}v4"/><text x="${f1(x(10 ** e))}" y="${BOX.bottom + 15}" text-anchor="middle">10<tspan dy="-4" font-size="8">−${-e}</tspan></text>`).join("");
  const ys = [-6, -5, -4, -3, -2].map((e) => `<path class="rp-tick" d="M${BOX.left} ${f1(y(10 ** e))}h-4"/><text x="${BOX.left - 7}" y="${f1(y(10 ** e) + 3.5)}" text-anchor="end">${percent(10 ** e)}</text>`).join("");
  const cases = CASES.map((c) => {
    const [dx, dy, anchor] = PLACE[c.id];
    return `<circle class="rp-case" cx="${f1(x(c.base))}" cy="${f1(y(c.fpr))}" r="3.2"/>${["rp-halo", "rp-name"].map((k) => `<text class="${k}" x="${f1(x(c.base) + dx)}" y="${f1(y(c.fpr) + dy)}" text-anchor="${anchor}"${k === "rp-halo" ? ' aria-hidden="true"' : ""}>${c.label}</text>`).join("")}`;
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Base rate against false positive rate, with lines of equal precision and four published cases">
<g data-part="lines">${linesHtml(START.recall)}</g>
<path class="rp-axis" d="M${BOX.left} ${BOX.top}V${BOX.bottom}H${BOX.right}"/>${xs}${ys}
<text x="${BOX.right}" y="12" text-anchor="end">precision</text>
<text x="${BOX.right}" y="${H - 8}" text-anchor="end">base rate</text>
<text x="0" y="12">false positive rate</text>
<g data-part="point">${pointHtml(START)}</g>${cases}
</svg>`;
}

export function sumHtml(r: Rates): string {
  const o = outcome(r);
  return `<b>${percent(o.precision)} of alerts are correct</b><span>${often(o.found)} detected</span><span>${o.missed > 0 ? often(o.missed) : "none"} missed</span><span>${often(o.false)} false</span>`;
}

export const sourceText = (r: Rates): string => CASES.find((c) => same(c, r))?.source ?? "Rates set by hand.";

export const SLIDERS = [
  { name: "base", title: "Base rate", show: oneIn },
  { name: "fpr", title: "False positive rate", show: percent },
  { name: "recall", title: "Recall", show: (v: number) => `${round(v * 100, 3)}%` },
  { name: "events", title: "Events per day", show: (v: number) => round(v, 3) },
] as const;

export const toSlider = (name: keyof Rates, v: number): number => (name === "recall" ? v : Math.log10(v));
export const fromSlider = (name: keyof Rates, v: number): number => (name === "recall" ? v : 10 ** v);

export function render(): string {
  const presets = CASES.map((c) => `<label><input type="radio" name="rp-case" value="${c.id}"${c === START ? " checked" : ""} disabled><span>${c.name}</span></label>`).join("");
  const sliders = SLIDERS.map(({ name, title, show }) => `<label class="rp-slider"><span>${title}: <output data-part="${name}-out">${show(START[name])}</output></span><input type="range" name="${name}" min="${RANGE[name][0]}" max="${RANGE[name][1]}" step="0.01" value="${toSlider(name, START[name])}" aria-valuetext="${show(START[name])}" disabled></label>`).join("");
  return `<fieldset class="rp-cases"><legend>Published case</legend><div>${presets}</div></fieldset>
<p class="rp-sum" data-part="sum" aria-live="polite">${sumHtml(START)}</p>
<div class="rp-map">${map()}</div>
<div class="rp-sliders">${sliders}</div>
<p class="rp-source" data-part="source">${sourceText(START)}</p>`;
}

// Two still charts of measured errors. data.json is a copy of learning_curves.json from the experiments; a test compares them.

import data from "./data.json" with { type: "json" };

interface Point {
  kind: string;
  shuffled: boolean;
  n: number;
  error: number;
  low: number;
  high: number;
}
type Needs = Record<string, { times: number }>;

const W = 320;
const H = 270;
const L = 34;
const B = 38;
const N = [80, 65000];
const Y = [0.006, 0.4];
/** In the order they are drawn and listed. */
export const KINDS: Record<string, string> = {
  full: "fully connected",
  "conv-stride": "convolutions only",
  conv: "convolutions and pooling",
};

const f = (v: number): string => v.toFixed(1);
const x = (n: number): number => L + (Math.log(n / N[0]) / Math.log(N[1] / N[0])) * (W - L - 6);
const y = (e: number): number => 8 + (Math.log(Y[1] / e) / Math.log(Y[1] / Y[0])) * (H - B - 8);

const points = data.points as Point[];
export const series = (kind: string, shuffled: boolean): Point[] =>
  points.filter((p) => p.kind === kind && p.shuffled === shuffled).sort((a, b) => a.n - b.n);

/** The sideways readings printed on the charts: from `from` at 1,000 digits across to the curve of `to`. */
export const ACROSS: { shuffled: boolean; from: string; to: string; needs: Needs }[] = [
  { shuffled: false, from: "conv-stride", to: "full", needs: data.full_needs_unpooled as Needs },
  { shuffled: false, from: "conv", to: "full", needs: data.full_needs as Needs },
  { shuffled: true, from: "full", to: "conv", needs: data.conv_needs_shuffled as Needs },
];
export const AT = 1000;

const label = (cls: string, at: number[], words: string): string =>
  ["lc-rim", cls].map((c) => `<text class="${c}" x="${f(at[0])}" y="${f(at[1])}">${words}</text>`).join("");

function chart(shuffled: boolean): string {
  const lines = Object.keys(KINDS).map((k) => {
    const s = series(k, shuffled);
    return `<g class="lc-${k}"><path class="lc-line" d="${s.map((p, i) => `${i ? "L" : "M"}${f(x(p.n))} ${f(y(p.error))}`).join("")}"/>${s
      .map((p) => `<path class="lc-spread" d="M${f(x(p.n))} ${f(y(p.low))}V${f(y(p.high))}"/><circle class="lc-dot" cx="${f(x(p.n))}" cy="${f(y(p.error))}" r="3"/>`)
      .join("")}</g>`;
  });
  const arrows = ACROSS.filter((a) => a.shuffled === shuffled).map((a) => {
    const times = a.needs[AT].times;
    const yy = y(series(a.from, shuffled).find((p) => p.n === AT)!.error);
    const x1 = x(AT * times) - 1;
    return `<path class="lc-across" d="M${f(x(AT) + 5)} ${f(yy)}H${f(x1 - 5)}"/><path class="lc-head" d="M${f(x1)} ${f(yy)}l-7 -4v8z"/>${label("lc-times", [x1 + 7, yy - 3], `${times.toFixed(1)}×`)}`;
  });
  const said = Object.entries(KINDS).map(([k, name]) => `${name}, ${series(k, shuffled).map((p) => `${(p.error * 100).toFixed(1)}% at ${p.n}`).join(", ")}`);
  return `<div><p class="lc-title">${shuffled ? "Same digits, pixels shuffled" : "Digits as they are"}</p>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${shuffled ? "With shuffled pixels" : "With the digits as they are"}: ${said.join("; ")}">
${[0.01, 0.03, 0.1, 0.3].map((e) => `<path class="lc-grid" d="M${L} ${f(y(e))}H${W - 6}"/><text class="lc-tick" x="${L - 5}" y="${f(y(e) + 4)}" text-anchor="end">${e * 100}%</text>`).join("")}
${[100, 1000, 10000, 50000].map((n) => `<text class="lc-tick" x="${f(x(n))}" y="${H - B + 17}" text-anchor="${n === 50000 ? "end" : "middle"}">${n.toLocaleString("en-US")}</text>`).join("")}<text class="lc-tick" x="${f((L + W) / 2)}" y="${H - 4}" text-anchor="middle">labelled digits</text><text class="lc-tick" x="${W - 6}" y="18" text-anchor="end">error on unseen digits</text>
${lines.join("")}${arrows.join("")}</svg></div>`;
}

const key = Object.entries(KINDS)
  .map(([k, name]) => `<li class="lc-${k}"><svg viewBox="0 0 30 10" width="30" height="10" aria-hidden="true"><path class="lc-line" d="M0 5H30"/><circle class="lc-dot" cx="15" cy="5" r="3"/></svg>${name}</li>`)
  .join("");

export const render = (): string => `<ul class="lc-key">${key}</ul><div class="lc-pair">${chart(false)}${chart(true)}</div>`;

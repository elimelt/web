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

const W = 320;
const H = 270;
const L = 34;
const B = 38;
const N = [80, 65000];
const Y = [0.007, 0.4];
const NAMES: Record<string, string> = { conv: "convolutional", full: "fully connected" };

const f = (v: number): string => v.toFixed(1);
const x = (n: number): number => L + (Math.log(n / N[0]) / Math.log(N[1] / N[0])) * (W - L - 6);
const y = (e: number): number => 8 + (Math.log(Y[1] / e) / Math.log(Y[1] / Y[0])) * (H - B - 8);

const points = data.points as Point[];
export const series = (kind: string, shuffled: boolean): Point[] =>
  points.filter((p) => p.kind === kind && p.shuffled === shuffled).sort((a, b) => a.n - b.n);

/** The sideways reading printed on each chart: from `few` at `n` digits across to the other curve. */
export const ACROSS = { plain: { few: "conv", n: 1000, needs: data.full_needs }, shuffled: { few: "full", n: 1000, needs: data.conv_needs_shuffled } };

function chart(shuffled: boolean): string {
  const lines = ["full", "conv"].map((k) => {
    const s = series(k, shuffled);
    return `<path class="lc-line lc-${k}" d="${s.map((p, i) => `${i ? "L" : "M"}${f(x(p.n))} ${f(y(p.error))}`).join("")}"/>${s
      .map((p) => `<path class="lc-spread lc-${k}" d="M${f(x(p.n))} ${f(y(p.low))}V${f(y(p.high))}"/><circle class="lc-dot lc-${k}" cx="${f(x(p.n))}" cy="${f(y(p.error))}" r="3"/>`)
      .join("")}`;
  });
  const a = shuffled ? ACROSS.shuffled : ACROSS.plain;
  const times = (a.needs as Record<string, { times: number }>)[a.n].times;
  const from = series(a.few, shuffled).find((p) => p.n === a.n)!;
  const [x0, x1, yy] = [x(a.n) + 5, x(a.n * times) - 1, y(from.error)];
  const labels = ["conv", "full"].map((k) => {
    const s = series(k, shuffled);
    const upper = s[1].error > series(k === "conv" ? "full" : "conv", shuffled)[1].error;
    const p = s[upper ? 1 : 2];
    return `<text class="lc-name lc-${k}" x="${f(x(p.n) + (upper ? 8 : -8))}" y="${f(y(p.error) + (upper ? -8 : 18))}" text-anchor="${upper ? "start" : "end"}">${NAMES[k]}</text>`;
  });
  return `<div><p>${shuffled ? "Same digits, pixels shuffled" : "Digits as they are"}</p>
<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${shuffled ? "With shuffled pixels" : "With the digits as they are"}: ${["conv", "full"].map((k) => `${NAMES[k]}, ${series(k, shuffled).map((p) => `${(p.error * 100).toFixed(1)}% at ${p.n}`).join(", ")}`).join("; ")}">
${[0.01, 0.03, 0.1, 0.3].map((e) => `<path class="lc-grid" d="M${L} ${f(y(e))}H${W - 6}"/><text class="lc-tick" x="${L - 5}" y="${f(y(e) + 4)}" text-anchor="end">${e * 100}%</text>`).join("")}
${[100, 1000, 10000, 50000].map((n) => `<text class="lc-tick" x="${f(x(n))}" y="${H - B + 17}" text-anchor="${n === 50000 ? "end" : "middle"}">${n.toLocaleString("en-US")}</text>`).join("")}<text class="lc-tick" x="${f((L + W) / 2)}" y="${H - 4}" text-anchor="middle">labelled digits</text><text class="lc-tick" x="${W - 6}" y="18" text-anchor="end">error on unseen digits</text>
${lines.join("")}<path class="lc-across" d="M${f(x0)} ${f(yy)}H${f(x1 - 5)}"/><path class="lc-head" d="M${f(x1)} ${f(yy)}l-7 -4v8z"/><text class="lc-times" x="${f(times < 4 ? x1 + 8 : x0 + 4)}" y="${f(times < 4 ? yy - 1 : yy - 7)}">${times.toFixed(times < 9.95 ? 1 : 0)}×</text>
${labels.join("")}</svg></div>`;
}

export const render = (): string => `<div class="lc-pair">${chart(false)}${chart(true)}</div>`;

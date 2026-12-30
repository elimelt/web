// Analogy accuracy of the two word2vec models by training passes, beside the
// levels of two kinds of count vectors. Data from collect.py.

import data from "../../../../../../content/ml/nlp/word-embeddings-experiments/results.json" with { type: "json" };

const W = 560;
const H = 300;
const TOP = 0.26;
const LAST = 40;
/** The passes at which the caption compares the methods. */
const AT = 20;
type Run = { passes: number; analogy: number[] };
const level = (vectors: string, power: number | null): number => data.counts.find((c) => c.vectors === vectors && c.power === power)!.analogy[0];
const SHORT = level("ppmi svd", 0.5);
const LONG = level("ppmi", null);
const MODELS: [string, string, Run[]][] = [
  ["skipgram", "skip-gram", data.skipgram],
  ["cbow", "CBOW", data.cbow],
];

const f = (x: number): string => String(Math.round(x * 10) / 10);
export const px = (passes: number): number => 3 + (85 * Math.log(passes)) / Math.log(LAST);
export const py = (share: number): number => 100 * (1 - share / TOP);
const X = (p: number): string => f((px(p) * W) / 100);
const Y = (s: number): string => f((py(s) * H) / 100);
export const percent = (x: number): string => `${(100 * x).toFixed(1)}%`;
const at = (rows: Run[], passes: number): number => rows.find((r) => r.passes === passes)!.analogy[0];

/** Scores after twenty passes. */
export const FINAL: Record<string, number> = { "PPMI-SVD": SHORT, "skip-gram": at(data.skipgram, AT), CBOW: at(data.cbow, AT) };

export function chart(): string {
  const lines = [SHORT, LONG].map((v) => `<path class="pr-level" d="M0 ${Y(v)}H${W}"/>`).join("");
  const curves = MODELS.map(([key, , all]) => {
    return `<g class="pr-${key}"><path class="pr-curve" d="M${all.map((r) => `${X(r.passes)} ${Y(r.analogy[0])}`).join("L")}"/>${all
      .map((r) => `<path class="pr-range" d="M${X(r.passes)} ${Y(r.analogy[1])}V${Y(r.analogy[2])}"/><circle class="pr-run" cx="${X(r.passes)}" cy="${Y(r.analogy[0])}" r="4.2"/>`)
      .join("")}</g>`;
  }).join("");
  const text = (cls: string, passes: number, share: number, t: string) => `<span class="${cls}" style="left:${f(px(passes))}%;top:${f(py(share))}%">${t}</span>`;
  const names = MODELS.map(([key, name, all]) => {
    const last = all.at(-1)!;
    return text(`pr-name pr-last pr-${key}`, last.passes, last.analogy[0], name);
  }).join("");
  return `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true"><path class="pr-column" d="M${X(AT)} 0V${H}"/>${lines}${curves}</svg>${text("pr-name pr-counts", 1, SHORT, "PPMI-SVD, 100 numbers")}${text("pr-name pr-counts", 1, LONG, "PPMI, full rows")}${names}`;
}

export const alt = (): string =>
  MODELS.map(([, name, all]) => `${name}: ${all.map((r) => `${percent(r.analogy[0])} after ${r.passes}`).join(", ")}`).join(". ") + `. PPMI-SVD with 100 numbers: ${percent(SHORT)}. Full PPMI rows: ${percent(LONG)}.`;

export function caption(): string {
  const scores = Object.entries(FINAL)
    .sort((a, b) => b[1] - a[1])
    .map(([name, share]) => `${name} ${percent(share)}`)
    .join(", ");
  return `After ${AT} passes: ${scores}.`;
}

export function render(): string {
  const ticks = data.skipgram.map((r) => `<span class="pr-x" style="left:${f(px(r.passes))}%">${r.passes}</span>`).join("");
  return `<p class="pr-title">Analogy questions answered correctly, by training passes over the text</p>
<div class="pr-frame"><div class="pr-chart" role="img" aria-label="${alt()}">${chart()}</div>${[0, 0.1, 0.2].map((v) => `<span class="pr-y" style="top:${f(py(v))}%">${100 * v}%</span>`).join("")}${ticks}<span class="pr-x pr-unit">passes</span></div>
<p class="pr-verdict">${caption()}</p>`;
}

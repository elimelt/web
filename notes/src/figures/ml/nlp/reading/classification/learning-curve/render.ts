// A still: accuracy on new reviews against the number of labelled ones, with
// one standard deviation either side. Both models have their one setting chosen
// inside each training set. Data: results-learning-curve.json and tuned.json.

import data from "../../../../../../../content/ml/nlp/reading/classification-experiments/results-learning-curve.json" with { type: "json" };
import tuned from "../../../../../../../content/ml/nlp/reading/classification-experiments/tuned.json" with { type: "json" };

interface Runs {
  mean: number;
  std: number;
}

const curve = data.learning_curve;
const LOW = 50;
const HIGH = 92;
const sizes = curve.sizes;
const x = (n: number) => ((Math.log(n) - Math.log(sizes[0])) / (Math.log(sizes.at(-1)!) - Math.log(sizes[0]))) * 100;
const y = (p: number) => ((HIGH - p) / (HIGH - LOW)) * 100;
const W = 640;
const H = 340;
const at = (n: number, p: number) => `${f((x(n) * W) / 100)},${f((y(p) * H) / 100)}`;
const f = (v: number) => v.toFixed(2);

export const series = [
  { runs: curve.lr_binary, name: "Logistic regression", tone: "lc-lr" },
  { runs: tuned.binary_mnb_tuned, name: "Naive Bayes", tone: "lc-nb" },
].map(({ runs, name, tone }) => ({
  name,
  tone,
  points: sizes.map((n) => {
    const { mean, std } = (runs as Record<string, Runs>)[n];
    return { n, mean: mean * 100, sd: std * 100 };
  }),
}));

export function render(): string {
  const grid = [50, 60, 70, 80, 90];
  const drawn = series
    .map(({ points, tone }) => {
      const up = points.map((p) => at(p.n, p.mean + p.sd));
      const down = points.map((p) => at(p.n, p.mean - p.sd)).reverse();
      return `<svg class="lc-band ${tone}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polygon fill="currentColor" fill-opacity="0.13" points="${[...up, ...down].join(" ")}"/><polyline fill="none" stroke="currentColor" stroke-width="2" points="${points.map((p) => at(p.n, p.mean)).join(" ")}"/></svg>`;
    })
    .join("");
  const dots = series.map(({ points, tone }) => points.map((p) => `<i class="lc-dot ${tone}" style="left:${f(x(p.n))}%;top:${f(y(p.mean))}%"></i>`).join("")).join("");
  const label = (s: (typeof series)[number], where: string, line: number) => `<span class="lc-label ${s.tone} ${where}" style="left:100%;top:${f(y(line))}%">${s.name} <b>${s.points.at(-1)!.mean.toFixed(1)}%</b></span>`;
  const [lr, nb] = series;
  return `<div class="lc-plot">
${drawn}${grid.map((g) => `<span class="lc-grid" style="top:${f(y(g))}%"></span><span class="lc-y" style="top:${f(y(g))}%">${g}%</span>`).join("")}${dots}
${label(lr, "lc-above", 90)}${label(nb, "lc-below", 80)}
</div>
<div class="lc-x">${sizes.map((n) => `<span style="left:${f(x(n))}%">${n.toLocaleString("en-US")}</span>`).join("")}</div>
<p class="lc-note">New reviews called right, by the number of labelled reviews trained on. Naive Bayes is the binary kind, with the amount added to each count chosen on held-out reviews. Shaded: one standard deviation over 50 random subsets, or ten folds at 1,800.</p>`;
}

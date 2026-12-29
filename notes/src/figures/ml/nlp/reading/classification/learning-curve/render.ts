// A still: accuracy on new reviews against the number of labelled ones, with
// one standard deviation either side. Data: results-learning-curve.json.

import data from "../../../../../../../content/ml/nlp/reading/classification-experiments/results-learning-curve.json" with { type: "json" };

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
  { key: "lr_binary", name: "Logistic regression", tone: "lc-lr" },
  { key: "binary_mnb", name: "Naive Bayes", tone: "lc-nb" },
].map((s) => {
  const runs = (curve as unknown as Record<string, Record<string, Runs>>)[s.key];
  return { ...s, points: sizes.map((n) => ({ n, mean: runs[n].mean * 100, sd: runs[n].std * 100 })) };
});

export function render(): string {
  const grid = [50, 60, 70, 80, 90];
  const drawn = series
    .map(({ points, tone }) => {
      const up = points.map((p) => at(p.n, p.mean + p.sd));
      const down = points.map((p) => at(p.n, p.mean - p.sd)).reverse();
      return `<svg class="${tone}" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polygon fill="currentColor" fill-opacity="0.13" points="${[...up, ...down].join(" ")}"/><polyline fill="none" stroke="currentColor" stroke-width="2" points="${points.map((p) => at(p.n, p.mean)).join(" ")}"/></svg>`;
    })
    .join("");
  const dots = series.map(({ points, tone }) => points.map((p) => `<i class="${tone}" style="left:${f(x(p.n))}%;top:${f(y(p.mean))}%"></i>`).join("")).join("");
  const label = (p: { n: number; mean: number }, tone: string, text: string, where: string) => `<span class="lc-label ${tone} ${where}" style="left:${f(x(p.n))}%;top:${f(y(p.mean))}%">${text}</span>`;
  const [lr, nb] = series;
  return `<div class="lc-plot">
${drawn}${grid.map((g) => `<hr style="top:${f(y(g))}%"><span class="lc-y" style="top:${f(y(g))}%">${g}%</span>`).join("")}${dots}
${label(lr.points.at(-1)!, lr.tone, `${lr.name} <b>${lr.points.at(-1)!.mean.toFixed(1)}%</b>`, "lc-above")}${label(nb.points.at(-1)!, nb.tone, `${nb.name} <b>${nb.points.at(-1)!.mean.toFixed(1)}%</b>`, "lc-below")}
</div>
<div class="lc-x">${sizes.map((n) => `<span style="left:${f(x(n))}%">${n.toLocaleString("en-US")}</span>`).join("")}</div>
<p class="lc-note">New reviews called right, by the number of labelled reviews trained on. Shaded: one standard deviation over 50 random subsets, or ten folds at 1,800.</p>`;
}

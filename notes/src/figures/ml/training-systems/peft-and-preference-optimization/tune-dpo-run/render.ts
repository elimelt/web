// Markup for the training run: two small charts over the same steps. Lines
// are drawn in a box that stretches; every word is HTML and keeps its size.

import { LAST, plain, seeds, type Point } from "./model.ts";

interface Line {
  key: string;
  points: Point[];
  name: string;
  /** Where the name goes, in percent of the box. */
  at: [number, number];
}

function chart(title: string, low: number, high: number, ticks: number[], unit: string, lines: Line[], label: string): string {
  const x = (step: number): number => (step / LAST) * 100;
  const y = (v: number): number => ((high - v) / (high - low)) * 100;
  const path = (p: Point[], i: number): string => p.map((v, k) => `${x(plain.steps[k]).toFixed(2)},${y(v[i]).toFixed(2)}`).join(" ");
  const band = (p: Point[]): string => `${path(p, 2)} ${path(p, 1).split(" ").reverse().join(" ")}`;
  return `<div class="td-chart"><p class="td-title">${title}</p>
<div class="td-box" role="img" aria-label="${label}">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${ticks.map((t) => `<line class="${t ? "td-grid" : "td-zero"}" x1="0" x2="100" y1="${y(t).toFixed(2)}" y2="${y(t).toFixed(2)}" vector-effect="non-scaling-stroke"/>`).join("")}${lines.map((l) => `<polygon class="td-${l.key}-band" points="${band(l.points)}"/><polyline fill="none" class="td-${l.key}" points="${path(l.points, 0)}" vector-effect="non-scaling-stroke"/>`).join("")}</svg>
${ticks.map((t) => `<span class="td-tick" style="top:${y(t).toFixed(2)}%">${t < 0 ? "−" : ""}${Math.abs(t)}${unit}</span>`).join("")}
${lines.map((l) => `<b class="td-name td-${l.key}-name" style="left:${l.at[0]}%;top:${l.at[1]}%">${l.name}</b>`).join("")}
</div>
<div class="td-steps">${[0, 40, 80, 120].map((s) => `<span style="left:${x(s).toFixed(2)}%">${s ? s : "start"}</span>`).join("")}</div></div>`;
}

export function render(): string {
  const end = plain.steps.length - 1;
  const n = (v: number) => v.toFixed(0).replace("-", "−");
  return `<div class="td-charts">${chart(
    "Change in log-probability of the answers",
    -150,
    8,
    [0, -50, -100, -150],
    "",
    [
      { key: "bad", points: plain.bad, name: "rejected", at: [42, 70] },
      { key: "good", points: plain.good, name: "preferred", at: [60, 28] },
    ],
    `After ${LAST} steps the preferred answers have changed by ${n(plain.good[end][0])} and the rejected ones by ${n(plain.bad[end][0])}.`,
  )}${chart("New stories in which somebody is happy", 0, 100, [0, 50, 100], "%", [{ key: "happy", points: plain.happy, name: "", at: [0, 0] }], `The share goes from ${n(plain.happy[0][0])}% to ${n(plain.happy[end][0])}%, with a peak of ${n(Math.max(...plain.happy.map((p) => p[0])))}%.`)}</div>
<p class="td-foot">Training steps, 16 pairs each. Openings that were not trained on; mean and range of ${["no", "one", "two", "three", "four", "five"][seeds]} runs.</p>`;
}

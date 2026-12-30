// A still plot of results_edges_curve.json (edges.py curve): test accuracy
// against the share of links that join two papers of one topic, as Cora's
// links are replaced a tenth at a time, in two ways.

import data from "../../../../../../content/ml/deep-learning/graph-neural-networks-experiments/results_edges_curve.json" with { type: "json" };

export interface Dot {
  same: number;
  test: number;
  sd: number;
}
export const dots = (how: string): Dot[] =>
  data.points
    .filter((p) => p.rule === "long" && (p.how === how || p.share === 0))
    .map((p) => ({ same: p.same_topic * 100, test: p.test.mean, sd: p.test.std }))
    .sort((a, b) => a.same - b.same);
export const words: number = data.words_long.mean;

/** Where a line through the dots passes the words-only accuracy, in % same-topic links. */
export function crossings(line: Dot[]): number[] {
  return line.slice(1).flatMap((b, k) => {
    const a = line[k];
    return (a.test - words) * (b.test - words) < 0 ? [a.same + ((words - a.test) / (b.test - a.test)) * (b.same - a.same)] : [];
  });
}

const W = 430;
const H = 330;
const [L, R, T, B] = [42, 8, 14, 48];
export const x = (v: number): number => L + (v / 90) * (W - L - R);
export const y = (v: number): number => H - B - ((v - 14) / 76) * (H - T - B);
const at = (d: Dot): string => `${x(d.same).toFixed(1)},${y(d.test).toFixed(1)}`;

export function render(): string {
  const random = dots("random");
  const ring = dots("ring");
  const cora = random[random.length - 1];
  const grid = [20, 40, 60, 80].map((v) => `<line class="tc-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="tc-tick" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`);
  const ticks = [0, 20, 40, 60, 80].map((v) => `<text class="tc-tick" x="${x(v)}" y="${H - B + 18}" text-anchor="middle">${v}%</text>`);
  const line = (d: Dot[], c: string) => `<polyline class="${c}" points="${d.map(at).join(" ")}"/>${d.map((p) => `<circle class="${c}" cx="${x(p.same).toFixed(1)}" cy="${y(p.test).toFixed(1)}" r="3.2"/>`).join("")}`;
  const say = `Accuracy falls from ${cora.test.toFixed(0)}% on Cora's own links to ${random[0].test.toFixed(0)}% when all are random. When they lead to a set topic it falls and then rises to ${ring[0].test.toFixed(0)}% with no same-topic link left. Words alone give ${words.toFixed(0)}%.`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${say}">
${grid.join("")}${ticks.join("")}
<line class="tc-base" x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}"/>
<line class="tc-words" x1="${L}" x2="${W - R}" y1="${y(words)}" y2="${y(words)}"/>
<text class="tc-name" x="${W - R}" y="${y(words) + 17}" text-anchor="end">words only: ${words.toFixed(0)}%</text>
${line(ring, "tc-ring")}${line(random, "tc-random")}
<text class="tc-name tc-ring" x="${x(ring[0].same) + 8}" y="${y(ring[0].test) - 10}">to the next topic: ${ring[0].test.toFixed(0)}%</text>
<text class="tc-name tc-random" x="${x(random[0].same) + 12}" y="${y(random[0].test) + 16}">to any paper: ${random[0].test.toFixed(0)}%</text>
<text class="tc-name" x="${W - R}" y="${y(cora.test) - 12}" text-anchor="end">start: Cora's own links</text>
<path class="tc-arrow" d="M${x(62)} ${y(82)}H${x(44)}m7 -4.5l-7 4.5l7 4.5"/>
<text class="tc-name" x="${x(42)}" y="${y(82) + 5}" text-anchor="end">more links redirected</text>
<text class="tc-axis" x="${(L + W - R) / 2}" y="${H - 6}" text-anchor="middle">links that join two papers of one topic</text>
</svg>
<p class="tc-caption">Test accuracy as Cora's links are redirected, a tenth more at each dot. Means of ${data.seeds} runs.</p>`;
}

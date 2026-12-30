// Two still figures from recorded runs on the keys 0..60,974,807.
// data.json comes from hashing-experiments/gaps.py.

import data from "./data.json" with { type: "json" };

const f = (x: number): string => String(Math.round(x * 10) / 10);

/** What the gaps predict against what HyperLogLog said, both over the true count. */
export function scatter(): string {
  const S = 300;
  const at = (v: number) => (v / 2.1) * S;
  const grid = [0, 1, 2]
    .map((v) => `<path class="hp-grid" fill="none" stroke="currentColor" d="M${f(at(v))} 0V${S}M0 ${f(S - at(v))}H${S}"/><text fill="currentColor" x="${f(at(v))}" y="${S + 17}" text-anchor="middle">${v}</text><text fill="currentColor" x="-8" y="${f(S - at(v) + 4)}" text-anchor="end">${v}</text>`)
    .join("");
  const dots = data.predicted.map((p, i) => `<circle fill="currentColor" cx="${f(at(p))}" cy="${f(S - at(data.families.ms.hll[i]))}" r="3"/>`).join("");
  return `<svg viewBox="-34 -26 336 352" role="img" aria-label="200 multipliers. HyperLogLog's estimate against the one computed from the gaps: the points lie on the diagonal, from near 0 up to 2, most of them above 1.">
<text fill="currentColor" x="0" y="-13">HyperLogLog’s estimate, over the true count</text>${grid}<path class="hp-diagonal" fill="none" stroke="currentColor" d="M0 ${S}L${S} 0"/>${dots}</svg>
<p>Estimate from the gaps, over the true count</p>`;
}

const ROWS: { key: keyof typeof data.families; name: string; keys: string; ns: string }[] = [
  { key: "ms", name: "multiply", keys: "few collisions", ns: "1.8" },
  { key: "mas", name: "multiply_add", keys: "2-independent", ns: "2.8" },
  { key: "fmix", name: "mix", keys: "no guarantee", ns: "4.1" },
  { key: "tab", name: "tabulate", keys: "3-independent", ns: "6.3" },
  { key: "poly4", name: "cubic", keys: "4-independent", ns: "6.9" },
];

const strip = (values: number[], what: string): string => {
  const sorted = [...values].sort((a, b) => a - b);
  const d = values.map((v) => `M${f(v * 500)} 0V10`).join("");
  return `<svg viewBox="0 0 1000 10" preserveAspectRatio="none" role="img" aria-label="${what}: from ${sorted[0]} to ${sorted.at(-1)}, median ${((sorted[99] + sorted[100]) / 2).toFixed(2)}"><path class="hf-truth" stroke="currentColor" d="M500 0V10"/><path stroke="currentColor" d="${d}"/></svg>`;
};
const axis = `<span class="hf-axis" aria-hidden="true"><small>0</small><small>1</small><small>2</small></span>`;

export function families(): string {
  const rows = ROWS.map(
    (r) => `<div class="hf-name"><code>${r.name}</code> <small>${r.keys}, ${r.ns} ns</small></div>
<div>${strip(data.families[r.key].hll, `${r.name}, HyperLogLog's estimate over the true count`)}</div><div>${strip(data.families[r.key].cm, `${r.name}, Count-Min's mean error over a random hash's`)}</div>`,
  ).join("");
  return `<div class="hf-grid"><span></span><span class="hf-what"><b>HyperLogLog</b> estimate, over the true count</span><span class="hf-what"><b>Count-Min</b> mean error, over a random hash’s</span>${rows}<span class="hf-gone"></span>${axis}${axis}</div>`;
}

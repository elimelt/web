// Markup of the two rulers. draw() gives everything that depends on the
// question, so the page's first picture and every later one are the same code.

import { count } from "#lib/format.ts";
import { type Answer, MARKS, type Ruler, answer, askFor, at, data } from "./model.ts";

export const START = askFor(99.5);
const RULERS: Ruler[] = ["position", "value"];
const pc = (x: number): string => `${(100 * x).toFixed(2)}%`;

export const percentile = (q: number): string => {
  const p = q / 1000;
  return `p${Number(p.toFixed(p < 90 ? 1 : p < 99.9 ? 2 : 3))}`;
};

function off(x: number, digits: number): string {
  const size = Math.abs(100 * x);
  const shown = size.toFixed(digits < 2 && size >= 10 ? 0 : digits);
  return Number(shown) === 0 ? "exact" : `${shown}% too ${x < 0 ? "low" : "high"}`;
}

export interface Drawn {
  x: string;
  /** Moves the label left by its own share of the width, so it never leaves the plot. */
  back: string;
  ask: string;
  rulers: Record<Ruler, { mark: number; from: string; width: string; answer: string; inValue: string; inPosition: string }>;
}

export function draw(i: number): Drawn {
  const ask = data.asks[i];
  const x = at(ask[0]);
  const one = (r: Ruler) => {
    const a: Answer = answer(r, ask);
    const m = at(a.value);
    return {
      mark: a.mark,
      from: pc(Math.min(x, m)),
      width: pc(Math.abs(x - m)),
      answer: a.value < 10 && a.value % 1 ? a.value.toFixed(1) : count(Math.round(a.value)),
      inValue: off(a.inValue, 1),
      inPosition: off(a.inPosition, 2),
    };
  };
  return { x: pc(x), back: pc(-x), ask: `${percentile(ask[1])} is ${count(ask[0])}`, rulers: { position: one("position"), value: one("value") } };
}

export const spoken = (d: Drawn): string => `${d.ask}. By position: ${d.rulers.position.answer}. By value: ${d.rulers.value.answer}.`;

export function render(): string {
  const d = draw(START);
  const top = Math.max(...data.bars);
  const w = 100 / MARKS;
  const bars = data.bars.map((c, i) => `<i style="left:${(i * w).toFixed(3)}%;width:${w.toFixed(3)}%;height:${((100 * c) / top).toFixed(1)}%"></i>`).join("");
  const row = (r: Ruler) => {
    const marks = data[r].map(([v], i) => `<i${i === d.rulers[r].mark ? ' class="on"' : ""} style="left:${pc(at(v))}"></i>`).join("");
    return `<p class="qr-name">${MARKS} marks, evenly by ${r}</p><div class="qr-marks" data-ruler="${r}">${marks}<b data-part="${r}-miss" style="left:${d.rulers[r].from};width:${d.rulers[r].width}"></b></div>`;
  };
  const line = (r: Ruler) => {
    const promised = (which: Ruler, most: number, digits: number) => (which === r ? `<small>at most ${(100 * most).toFixed(digits)}%</small>` : "");
    return `<tr class="qr-${r}"><th scope="row">By ${r}</th><td data-part="${r}-answer">${d.rulers[r].answer}</td>
<td><span data-part="${r}-in-value">${d.rulers[r].inValue}</span>${promised("value", data.alpha, 1)}</td>
<td><span data-part="${r}-in-position">${d.rulers[r].inPosition}</span>${promised("position", 0.5 / MARKS, 2)}</td></tr>`;
  };
  const ticks = [1, 10, 100, 1000, 10000].map((v) => `<span style="left:${pc(at(v))}">${count(v)}</span>`).join("");
  return `<div class="qr-plot" data-part="plot" style="--x:${d.x};--back:${d.back}">
<p class="qr-ask" data-part="ask">${d.ask}</p>
<div class="qr-line"></div>
<div class="qr-bars" role="img" aria-label="How the ${count(data.n)} timings spread from 1 to 30,000 on a logarithmic axis: most lie between 50 and 2,000">${bars}</div>
${RULERS.map(row).join("")}
<div class="qr-track"><input type="range" name="question" min="0" max="${data.asks.length - 1}" value="${START}" aria-label="Which percentile" aria-valuetext="${spoken(d)}" disabled><s></s></div>
<div class="qr-ticks" aria-hidden="true">${ticks}</div>
<p class="qr-axis">response timing, on a logarithmic scale</p>
</div>
<table class="qr-read"><thead><tr><td></td><th scope="col">answers</th><th scope="col">off in value</th><th scope="col">off in position</th></tr></thead><tbody>${RULERS.map(line).join("")}</tbody></table>`;
}

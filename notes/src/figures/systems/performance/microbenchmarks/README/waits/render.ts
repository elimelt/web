// A still drawing: how long each load waits, and when its answer lands.
import { GAP, SPAN, WAIT, answers, loads, type Load } from "./model.ts";

const W = 360;
const X = (t: number) => (t / SPAN) * W;
const n = (v: number) => String(+v.toFixed(2));

function lane(l: Load, y: number, h: number): string {
  const a = X(Math.max(0, l.start));
  const b = X(Math.min(SPAN, l.end));
  return `<rect class="dw-wait" x="${n(a + 0.4)}" y="${n(y)}" width="${n(b - a - 0.8)}" height="${h}"/>`;
}

const landings = (all: Load[], y: number): string =>
  answers(all).map((t) => `<path class="dw-answer" d="M${n(X(t))} ${y}l-3 -5.5h6z"/>`).join("");

export function render(): string {
  const list = loads(GAP);
  const chase = loads(WAIT);
  const lanes = Math.max(...list.map((l) => l.lane)) + 1;
  const top = 18;
  const bottom = top + lanes * 6;
  const second = bottom + 40;
  const axis = second + 27;
  return `<svg viewBox="0 0 ${W} ${axis + 13}" role="img" aria-label="Over ${SPAN} ns, ${lanes} overlapping loads give an answer every ${GAP} ns. Loads that wait for each other give two answers.">
<text x="0" y="11">Addresses known beforehand: <tspan class="dw-strong">an answer every 7.9 ns</tspan></text>
${list.map((l) => lane(l, top + l.lane * 6, 4.4)).join("")}
${landings(list, bottom + 7)}
<text x="0" y="${second - 7}">Each address in the last answer: <tspan class="dw-strong">one every 97.4 ns</tspan></text>
${chase.map((l) => lane(l, second, 4.4)).join("")}
${landings(chase, second + 13)}
<path class="dw-axis" d="M0 ${axis}H${W}${[0, 50, 100, 150, 200].map((t) => `M${n(X(t))} ${axis}v3`).join("")}"/>
${[0, 50, 100, 150, 200].map((t) => `<text class="dw-tick" x="${n(X(t))}" y="${axis + 12}" text-anchor="${t === 0 ? "start" : t === 200 ? "end" : "middle"}">${t}${t === 200 ? " ns" : ""}</text>`).join("")}
</svg>
<p class="dw-key"><span><i></i> one load waiting</span> <span><b></b> its answer</span></p>`;
}

// Both errors against the number of steps, on a logarithmic scale, where losing
// the same share at every step is a straight line.

import { linear, log, text, twice, type Scale } from "../chart.ts";
import { GOAL, KEEPS, OPENING, PLAIN, SIZES, errors, stepsNeeded, type State } from "./model.ts";

const STEPS = 200, TOP = 10, LOW = 1e-7;

/** The curve, cut where it leaves the drawing. */
function curve(e: number[], x: Scale, y: Scale): string {
  const v = e.map((a) => Math.log(Math.max(Math.abs(a), 1e-300)));
  const lo = Math.log(LOW), hi = Math.log(TOP);
  const at = (k: number, w: number) => `${x(k).toFixed(1)} ${y(Math.exp(w)).toFixed(1)}`;
  let d = "", open = false;
  for (let k = 1; k < v.length; k++) {
    const [a, b] = [v[k - 1], v[k]];
    const from = Math.max(lo, Math.min(hi, a)), to = Math.max(lo, Math.min(hi, b));
    if ((a <= lo && b <= lo) || (a >= hi && b >= hi)) {
      open = false;
      continue;
    }
    const part = (w: number) => (a === b ? 0 : (w - a) / (b - a));
    if (!open || from !== a) d += `M${at(k - 1 + part(from), from)}`;
    d += `L${at(k - 1 + part(to), to)}`;
    open = to === b;
  }
  return d;
}

export function chart(s: State): string {
  return twice((w, narrow) => {
    const h = narrow ? 250 : 280, l = narrow ? 66 : 74, r = w - 8, base = h - 24, top = 28;
    const x = linear(0, STEPS, l, r), y = log(LOW, TOP, base, top);
    const rules = ([[1, "1"], [1e-3, "0.001"]] as [number, string][]).map(([v, t]) => `<path class="oc-rule" d="M${l} ${y(v).toFixed(1)}H${r}"/>${text(l - 8, y(v) + 4, t, "", "end")}`).join("");
    const goal = `<path class="om-goal" d="M${l} ${y(GOAL).toFixed(1)}H${r}"/>${text(l - 8, y(GOAL) + 4, "a millionth", "", "end")}`;
    // Its name ends where the dotted line does, clear of the line at both ends of the words.
    const without = errors(PLAIN, 1, STEPS);
    const [name, words] = (narrow ? ["no momentum", 86] : ["0.0198, no momentum", 140]) as [string, number];
    const first = Math.round(STEPS * (1 - words / (r - l)));
    const plain = `<path class="oc-other" d="${curve(without, x, y)}"/>${text(r, y(Math.abs(without[first])) - 7, name, "", "end")}`;
    const axis = [0, 100, STEPS].map((k) => text(x(k), base + 18, k === STEPS ? `${k} steps` : String(k), "", k === 0 ? "start" : k === STEPS ? "end" : "middle")).join("");
    const lines = `<path class="om-along" d="${curve(errors(s, 1, STEPS), x, y)}"/><path class="om-across" d="${curve(errors(s, 100, STEPS), x, y)}"/>`;
    return { h, body: `${text(l, 13, "Error, on either side")}${rules}${goal}${plain}${lines}${axis}` };
  }, `Error along the floor and across the valley after 0 to ${STEPS} steps of ${s.size} with momentum ${s.keep}`);
}

export function scoreHtml(s: State): string {
  const n = stepsNeeded(s);
  if (n === "grows") return "Across the valley, the error grows with each oscillation.";
  if (n === "never") return "Across the valley, the error oscillates without shrinking.";
  return `The error falls to a millionth after <b>${n.toLocaleString("en-US")} steps</b>.`;
}

const slider = (name: string, label: string, at: number, from: number, to: number, shown: number): string =>
  `<label><span>${label} <output data-part="${name}-shown">${shown}</output></span><input type="range" name="${name}" min="${from}" max="${to}" step="1" value="${at}" aria-valuetext="${shown}" disabled></label>`;

export function render(s: State = OPENING): string {
  return `<p class="om-key"><span class="om-k-along">Along the floor</span> <span class="om-k-across">Across the valley</span></p>
<div data-part="chart">${chart(s)}</div>
<div class="om-controls">${slider("size", "Step size", Math.round(s.size * 1000), SIZES.from, SIZES.to, s.size)}${slider("keep", "Momentum β", Math.round(s.keep * 100), KEEPS.from, KEEPS.to, s.keep)}</div>
<p class="om-score" data-part="score" aria-live="polite">${scoreHtml(s)}</p>
<figcaption>Each dip marks a change of sign, where the error passes the lowest point.</figcaption>`;
}

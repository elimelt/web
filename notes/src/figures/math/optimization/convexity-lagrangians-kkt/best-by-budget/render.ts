// One plot: the best total against the budget, and the line of one price above
// it. The line is read where it crosses the budget we have.

import { CURVES, PRICES, bestJobs, line, type Kind } from "./model.ts";

const W = 360;
const H = 262;
const BOX = { left: 26, right: 352, top: 30, bottom: 218 };

const PLOTS = {
  power: { wide: 3.2, tall: 3.6, across: [0, 1, 2, 3], up: [1, 2, 3], x: "units of power to divide", y: "most that can be carried", digits: 3 },
  jobs: { wide: 1.6, tall: 15, across: [0, 0.6, 1, 1.2], up: [5, 10], x: "size of the machine", y: "most that can be earned", digits: 2 },
};

const scales = (of: Kind) => {
  const { wide, tall } = PLOTS[of];
  return {
    x: (v: number) => +(BOX.left + (v / wide) * (BOX.right - BOX.left)).toFixed(1),
    y: (v: number) => +(BOX.bottom - (v / tall) * (BOX.bottom - BOX.top)).toFixed(1),
  };
};

/** What moves with the price. */
export function moving(of: Kind, price: number): string {
  const { x, y } = scales(of);
  const { wide, tall, digits } = PLOTS[of];
  const curve = CURVES[of];
  const at = (b: number) => line(of, price, b);
  // Cut the line where it leaves the plot, on the left or at the top.
  const from = Math.max(0, 1 - curve.ceiling(price) / price);
  const to = Math.min(wide, 1 + (tall - curve.ceiling(price)) / price);
  const top = curve.ceiling(price);
  const best = curve.best(1);
  const gap = y(best) - y(top) > 5;
  const dots = curve.touches(price).filter((b) => b <= wide).map((b) => `<circle class="bb-touch" cx="${x(b)}" cy="${y(at(b))}" r="4"/>`);
  return `${gap ? `<path class="bb-gap" d="M${x(1)} ${y(top)}V${y(best)}"/>` : ""}<path class="bb-line" d="M${x(from)} ${y(at(from))}L${x(to)} ${y(at(to))}"/>${dots.join("")}<circle class="bb-read" cx="${x(1)}" cy="${y(top)}" r="4.5"/><text class="bb-top" x="${x(1) - 9}" y="${y(top) - 9}" text-anchor="end">bound ${top.toFixed(digits)}</text>${of === "jobs" ? `<text class="bb-text" x="${x(1) + 7}" y="${(y(top) + y(best)) / 2 + 9}">${(top - best).toFixed(digits)}</text>` : ""}`;
}

const units = (n: number): string => `${n.toFixed(2)} ${Math.abs(n - 1) < 0.005 ? "unit" : "units"}`;

export function reading(of: Kind, price: number): string {
  const { ceiling, best, touches } = CURVES[of];
  const { digits } = PLOTS[of];
  const above = ceiling(price) - best(1);
  const over = above < 0.0005 ? "equal to the best" : `${above.toFixed(digits)} above the best`;
  if (of === "power") return `At this price the Lagrangian is largest with ${units(touches(price)[0])} of power, and the line touches the curve at that budget. At a budget of 1 the bound is ${ceiling(price).toFixed(digits)}, ${over}.`;
  const jobs = touches(price).map((b) => ["no job", "one job", "both jobs"][Math.round(b / 0.6)]);
  const rests = jobs.length > 1 ? "the Lagrangian is the same with no job, one or both, and the line touches all three corners" : `the Lagrangian is largest with ${jobs[0]}, and the line touches that corner`;
  return `At this price ${rests}. At a machine size of 1 the bound is ${ceiling(price).toFixed(digits)}, ${over}.`;
}

export const LABEL: Record<Kind, string> = { power: "Price of a unit of power", jobs: "Price of the whole machine" };

export function render(of: Kind): string {
  const { x, y } = scales(of);
  const p = PLOTS[of];
  const { min, max, start } = PRICES[of];
  const curve =
    of === "jobs"
      ? `M${x(0)} ${y(0)}H${x(0.6)}V${y(5)}H${x(1.2)}V${y(10)}H${x(p.wide)}`
      : Array.from({ length: 129 }, (_, k) => (p.wide * k) / 128)
          .map((b, k) => `${k ? "L" : "M"}${x(b)} ${y(CURVES.power.best(b))}`)
          .join("");
  const best = of === "jobs" ? bestJobs(1) : CURVES.power.best(1);
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${p.y}, against ${p.x}, under the line of one price">
<text class="bb-tick" x="0" y="13">${p.y}</text>
<path class="bb-ours" d="M${x(1)} ${BOX.top}V${BOX.bottom}"/>
<path class="bb-axis" d="M${BOX.left} ${BOX.bottom}H${BOX.right}"/>
${p.across.map((t) => `<text class="bb-tick" x="${x(t)}" y="${BOX.bottom + 17}" text-anchor="middle">${t}</text>`).join("")}
${p.up.map((t) => `<text class="bb-tick" x="${BOX.left - 7}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join("")}
<text class="bb-tick" x="${BOX.right}" y="${BOX.bottom + 36}" text-anchor="end">${p.x}</text>
<path class="bb-curve" d="${curve}"/>
<text class="bb-text" x="${x(1) + 8}" y="${y(best) + 18}">best ${best.toFixed(of === "jobs" ? 0 : 3)}</text>
<g data-part="moving">${moving(of, start)}</g>
</svg>
<label class="bb-slider"><span>${LABEL[of]} <output data-part="price">${start.toFixed(2)}</output></span><input type="range" name="tilt" min="${min}" max="${max}" step="0.01" value="${start.toFixed(2)}" disabled></label>
<p class="bb-reading" data-part="reading" aria-live="polite">${reading(of, start)}</p>`;
}

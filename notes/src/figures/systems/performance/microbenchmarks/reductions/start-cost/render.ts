// Time per call against array size, both logarithmic. Paths are stretched to
// the box, every word is HTML placed by percent.

import { KIB, MAX, MIN, ONE, START, best, firstWin, four, size, time } from "./model.ts";

const LOW = 0.04;
const HIGH = 4000;
const W = 600;
const H = 400;
/** Steps of the slider: a hundred to a factor of ten. */
export const toStep = (us: number): number => Math.round(100 * Math.log10(us / MIN));
export const fromStep = (step: number): number => MIN * 10 ** (step / 100);

const x = (i: number): number => (W * (i + 1.5)) / (KIB.length + 0.7);
const y = (us: number): number => H * (1 - Math.log(us / LOW) / Math.log(HIGH / LOW));
const line = (ts: number[], from = 0): string => ts.slice(from).map((t, i) => `${x(i + from).toFixed(1)} ${y(t).toFixed(1)}`).join("L");
const pc = (v: number, of: number): string => `${((100 * v) / of).toFixed(2)}%`;

export interface View {
  four: string;
  won: string;
  level: string;
  left: string;
  size: string;
  lead: string;
  cost: string;
  spoken: string;
}

export function view(start: number): View {
  const ts = four(start);
  const i = firstWin(start);
  const b = best(start);
  const back = ts.map((t, k) => [x(k), y(t)]).slice(i).reverse().map(([a, c]) => `${a.toFixed(1)} ${c.toFixed(1)}`).join("L");
  const lead = `${b.times.toFixed(1)} times as fast at ${size(KIB[b.at])}`;
  return {
    four: `M${line(ts)}`,
    won: `M${line(ONE, i)}L${back}Z`,
    level: `M0 ${y(start).toFixed(1)}H${W}`,
    left: pc(x(i), W),
    size: size(KIB[i]),
    lead,
    cost: time(start),
    spoken: `${time(start)}: threads are faster from ${size(KIB[i])}, at most ${lead}`,
  };
}

export const KINDS = [
  { name: "pool, spinning", key: "pool", us: START.pool },
  { name: "threads created per call", key: "create", us: START.create },
  { name: "pool, asleep", key: "asleep", us: START.asleep },
];

export function render(): string {
  const v = view(START.create);
  const ys = ([[0.1, "0.1 µs"], [1, "1 µs"], [10, "10 µs"], [100, "100 µs"], [1000, "1 ms"]] as const)
    .map(([us, t]) => ({ us, t }));
  const grid = ys.map(({ us }) => `M0 ${y(us).toFixed(1)}H${W}`).join("");
  const l2 = KIB.indexOf(2048);
  const xs = [16, 128, 1024, 8192, 65536].map((k) => `<span style="left:${pc(x(KIB.indexOf(k)), W)}">${size(k)}</span>`).join("");
  const dots = ONE.map((t, i) => `<i style="left:${pc(x(i), W)};top:${pc(y(t), H)}"></i>`).join("");
  const kinds = KINDS.map((k) => `<button type="button" data-kind="${k.key}" aria-pressed="${k.key === "create"}" disabled><b>${time(k.us)}</b> ${k.name}</button>`).join("");
  const ticks = KINDS.map((k) => `<i style="left:${pc(toStep(k.us), toStep(MAX))}"></i>`).join("");
  return `<div class="sc-plot">
<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="sc-grid" d="${grid}"/><path class="sc-l2" d="M${x(l2).toFixed(1)} 0V${H}"/><path class="sc-won" data-part="won" d="${v.won}"/><path class="sc-level" data-part="level" d="${v.level}"/><path class="sc-one" d="M${line(ONE)}"/><path class="sc-four" data-part="four" d="${v.four}"/></svg>
<div class="sc-dots" aria-hidden="true">${dots}</div>
<div class="sc-ys" aria-hidden="true">${ys.map(({ us, t }) => `<span style="top:${pc(y(us), H)}">${t}</span>`).join("")}</div>
<span class="sc-name sc-l2-name" style="right:calc(100% - ${pc(x(l2), W)})">one core’s L2 is full</span>
<span class="sc-name sc-one-name">one core</span><span class="sc-name sc-four-name">four threads</span>
<div class="sc-from" data-part="from" style="left:${v.left}"></div></div>
<div class="sc-xs" aria-hidden="true">${xs}</div>
<p class="sc-say" role="status">Four threads are faster from <b data-part="size">${v.size}</b>, and at most <span data-part="lead">${v.lead}</span>.</p>
<label class="sc-start"><span>Starting four threads costs <output data-part="cost">${v.cost}</output></span>
<span class="sc-slide"><span class="sc-ticks" aria-hidden="true">${ticks}</span><input type="range" name="start" min="0" max="${toStep(MAX)}" step="1" value="${toStep(START.create)}" aria-label="Cost of starting four threads" aria-valuetext="${v.spoken}" disabled></span></label>
<div class="sc-kinds">${kinds}</div>
<p class="sc-key">Time for one sum, against the size of the array. One core: the fastest loop recorded at each size. Four threads: recorded with a spinning pool, then moved by the difference in the cost of starting.</p>`;
}

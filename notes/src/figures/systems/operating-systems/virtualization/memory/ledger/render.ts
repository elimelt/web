// The two books of one stretch of memory: what the guest counts as in use, and
// what its process holds on the host. life.json comes from pack_life.py.
// Lines are stretched to the box; every word is HTML, so it keeps its size.

import { END, TOP, flat, middle, time, valueAt, type Guess, type Phase } from "./model.ts";

export interface Run {
  steps: Record<string, number[]>;
  levels: { before: number; held: number; freed: number; again: number };
  host: number[][];
  guest: number[][];
}
interface Word { t: number; mib: number; html: string; c?: "guest" | "host"; below?: boolean; right?: boolean; w?: number }

const f = (x: number): string => String(Math.round(x * 100) / 100);
export const left = (t: number): string => `${f((t / END) * 100)}%`;
export const top = (mib: number): string => `${f((1 - mib / TOP) * 100)}%`;
const path = (points: number[][]): string => points.filter(([t]) => t <= END).map(([t, v], i) => `${i ? "L" : "M"}${f((t / END) * 1000)} ${f((1 - v / TOP) * 1000)}`).join("");
export const guessPath = (g: Guess): string => path(g.values.map((v, i) => [time(g, i), v]));

/** The steps in which the level is a matter of opinion. */
export const phases = (r: Run): Phase[] => {
  const { hold, freed, take } = r.steps;
  return [
    { name: "while the guest holds 512 MiB", from: hold[0], to: freed[0] },
    { name: "after the guest has freed it", from: freed[0] + 1, to: take[1] },
    { name: "while the guest holds it again", from: hold[1], to: freed[1] },
    { name: "after the guest has freed it again", from: freed[1] + 1, to: END },
  ];
};

const says = (w: Word): string =>
  `<span class="lg-word${w.c ? ` lg-${w.c}` : ""}${w.below ? " lg-below" : ""}${w.right ? " lg-right" : ""}" style="${w.right ? `right:${f(100 - (w.t / END) * 100)}%` : `left:${left(w.t)}`};top:${top(w.mib)}${w.w ? `;max-width:${w.w}%` : ""}">${w.html}</span>`;

export function plot(r: Run, words: Word[], label: string, inside = "", more = ""): string {
  const { take, freed } = r.steps;
  const marks = [[take[0], "takes 512 MiB"], [freed[0], "frees it"], [take[1], "takes it again"], [freed[1], "frees it"]] as const;
  return `<div class="lg-plot">
<div class="lg-steps" aria-hidden="true">${marks.map(([t, s], i) => `<span style="left:${left(t)};width:${f((((marks[i + 1]?.[0] ?? END) - t) / END) * 100)}%">${s}</span>`).join("")}</div>
<div class="lg-area" data-part="area"><svg viewBox="0 0 1000 1000" preserveAspectRatio="none" role="img" aria-label="${label}">
${[200, 400, 600].map((v) => `<path class="lg-grid" d="M0 ${f((1 - v / TOP) * 1000)}H1000"/>`).join("")}${marks.map(([t]) => `<path class="lg-mark" d="M${f((t / END) * 1000)} 0V1000"/>`).join("")}
<path class="lg-line lg-guest" fill="none" stroke="blue" d="${path(r.guest)}"/>
<path class="lg-line lg-host" data-part="recorded" fill="none" stroke="orange" d="${path(r.host)}"/>${inside}
</svg>${words.map(says).join("")}${more}</div>
<div class="lg-y" aria-hidden="true">${[0, 200, 400, 600].map((v) => `<span style="top:${top(v)}">${v}${v === 600 ? " MiB" : ""}</span>`).join("")}</div>
<div class="lg-x" aria-hidden="true">${[0, 10, 20, 30].map((t) => `<span style="left:${left(t)}">${t}${t ? "" : " s"}</span>`).join("")}</div>
</div>`;
}

export function resultHtml(g: Guess, r: Pick<Run, "steps" | "levels">): string {
  const mine = valueAt(g, r.steps.take[1] - 0.5);
  return `Just before the guest takes memory again, your line is at <b>${mine} MiB</b>. The process held <b>${r.levels.freed} MiB</b>.`;
}

export function renderDraw(r: Run): string {
  const known = r.host.filter(([t]) => t <= r.steps.take[0]);
  const g = flat(r.steps.take[0], known.at(-1)![1]);
  const knobs = phases(r).map((p, k) => {
    const v = valueAt(g, middle(p));
    return `<button type="button" role="slider" class="lg-knob" data-k="${k}" style="left:${left(middle(p))};top:${top(v)}" aria-orientation="vertical" aria-valuemin="0" aria-valuemax="${TOP}" aria-valuenow="${v}" aria-valuetext="${v} MiB" aria-label="Your guess for the process, ${p.name}" disabled></button>`;
  });
  const inside = `<path class="lg-line lg-host" fill="none" stroke="orange" d="${path(known)}"/><path class="lg-line lg-guess" data-part="guess" fill="none" stroke="gray" d=""/>`;
  const words: Word[] = [
    { t: r.steps.freed[0] + 1.5, mib: 44, html: "in use, by the guest's count", c: "guest", w: 26 },
    { t: r.steps.freed[0], mib: r.levels.held, html: "held by its process on the host", c: "host", w: 60 },
  ];
  const label = `Memory in use by the guest's own count rises by 512 MiB, falls back, rises and falls again. The guest's process on the host rises to ${r.levels.held} MiB the first time and stays there.`;
  return `${plot(r, words, label, inside, `<div class="lg-knobs" data-part="knobs">${knobs.join("")}</div>`)}
<div class="lg-ask" data-part="ask"><p>Continue the orange line: draw across the plot, or move the four handles.</p><button type="button" data-part="show" disabled>Show the recording</button></div>
<p class="lg-result" data-part="result" aria-live="polite"></p>`;
}

export function renderTold(report: Run, balloon: Run & { events: (string | number)[][] }): string {
  const [out, back] = balloon.events.map((e) => Number(e[0]));
  const refused = balloon.steps["refused-ENOMEM"][0];
  const a = plot(report, [
    { t: report.steps.freed[0] + 3.6, mib: 330, html: "the guest reports free blocks", c: "host", w: 24 },
  ], `With free page reporting, the process falls from ${report.levels.held} to ${report.levels.freed} MiB within a few seconds after the guest frees its memory, and rises again when the guest takes it.`);
  const b = plot(balloon, [
    { t: out + 1.2, mib: 470, html: "the host inflates the balloon", c: "host", w: 24 },
    { t: refused, mib: 122, html: "512 MiB refused", c: "guest" },
    { t: back + 5.5, mib: 330, html: "the host lets go", c: "host", w: 24 },
  ], `With a balloon, the process stays at ${balloon.levels.held} MiB until the host asks for memory, then falls to ${balloon.levels.freed} MiB. The guest's next request is refused until the host deflates the balloon.`);
  return `<div class="lg-pair"><div><p class="lg-head">Free page reporting</p>${a}</div><div><p class="lg-head">A balloon</p>${b}</div></div>
<p class="lg-key"><i class="lg-guest"></i> in use, by the guest's count <i class="lg-host"></i> held by its process on the host</p>`;
}

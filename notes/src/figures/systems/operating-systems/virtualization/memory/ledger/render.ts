// Two measures of a guest's memory over time: what the guest counts as in use, and
// what its process holds on the host. life.json comes from pack_life.py.
// Lines are stretched to the box; every word is HTML, so it keeps its size.

/** The plot covers 36 s and 700 MiB. */
const END = 36;
const TOP = 700;

export interface Run {
  steps: Record<string, number[]>;
  levels: { before: number; held: number; freed: number; again: number };
  host: number[][];
  guest: number[][];
}
interface Word { t: number; mib: number; html: string; c?: "guest" | "host"; below?: boolean; right?: boolean; w?: number }

const f = (x: number): string => String(Math.round(x * 100) / 100);
const left = (t: number): string => `${f((t / END) * 100)}%`;
const top = (mib: number): string => `${f((1 - mib / TOP) * 100)}%`;
const path = (points: number[][]): string => points.filter(([t]) => t <= END).map(([t, v], i) => `${i ? "L" : "M"}${f((t / END) * 1000)} ${f((1 - v / TOP) * 1000)}`).join("");

const says = (w: Word): string =>
  `<span class="lg-word${w.c ? ` lg-${w.c}` : ""}${w.below ? " lg-below" : ""}${w.right ? " lg-right" : ""}" style="${w.right ? `right:${f(100 - (w.t / END) * 100)}%` : `left:${left(w.t)}`};top:${top(w.mib)}${w.w ? `;max-width:${w.w}%` : ""}">${w.html}</span>`;

function plot(r: Run, words: Word[], label: string): string {
  const { take, freed } = r.steps;
  const marks = [[take[0], "takes 512 MiB"], [freed[0], "frees it"], [take[1], "takes it again"], [freed[1], "frees it"]] as const;
  return `<div class="lg-plot">
<div class="lg-steps" aria-hidden="true">${marks.map(([t, s], i) => `<span style="left:${left(t)};width:${f((((marks[i + 1]?.[0] ?? END) - t) / END) * 100)}%">${s}</span>`).join("")}</div>
<div class="lg-area"><svg viewBox="0 0 1000 1000" preserveAspectRatio="none" role="img" aria-label="${label}">
${[200, 400, 600].map((v) => `<path class="lg-grid" d="M0 ${f((1 - v / TOP) * 1000)}H1000"/>`).join("")}${marks.map(([t]) => `<path class="lg-mark" d="M${f((t / END) * 1000)} 0V1000"/>`).join("")}
<path class="lg-line lg-guest" fill="none" stroke="blue" d="${path(r.guest)}"/>
<path class="lg-line lg-host" fill="none" stroke="orange" d="${path(r.host)}"/>
</svg>${words.map(says).join("")}</div>
<div class="lg-y" aria-hidden="true">${[0, 200, 400, 600].map((v) => `<span style="top:${top(v)}">${v}${v === 600 ? " MiB" : ""}</span>`).join("")}</div>
<div class="lg-x" aria-hidden="true">${[0, 10, 20, 30].map((t) => `<span style="left:${left(t)}">${t}${t ? "" : " s"}</span>`).join("")}</div>
</div>`;
}

/** Without reporting or a balloon: the process keeps what the guest has touched. */
export function renderHeld(r: Run): string {
  const words: Word[] = [
    { t: r.steps.freed[0], mib: 290, html: "in use, by the guest's count", c: "guest", w: 21 },
    { t: r.steps.freed[0], mib: r.levels.held, html: "held by its process on the host", c: "host", w: 60 },
  ];
  return plot(r, words, `Memory in use by the guest's own count rises by 512 MiB, falls back, rises and falls again. The guest's process on the host rises to ${r.levels.held} MiB the first time and stays there.`);
}

export function renderTold(report: Run, balloon: Run & { events: (string | number)[][] }): string {
  const [out, back] = balloon.events.map((e) => Number(e[0]));
  const a = plot(report, [
    { t: report.steps.freed[0] + 1.6, mib: 440, html: "free blocks reported", c: "host", w: 24 },
  ], `With free page reporting, the process falls from ${report.levels.held} to ${report.levels.freed} MiB within a few seconds after the guest frees its memory, and rises again when the guest takes it.`);
  const b = plot(balloon, [
    { t: out + 1.2, mib: 470, html: "the host inflates the balloon", c: "host", w: 24 },
    { t: back, mib: 122, html: "512 MiB refused", c: "guest", right: true, w: 24 },
    { t: back, mib: 290, html: "the host deflates it", c: "host", right: true, w: 24 },
  ], `With a balloon, the process stays at ${balloon.levels.held} MiB until the host asks for memory, then falls to ${balloon.levels.freed} MiB. The guest's next request is refused until the host deflates the balloon.`);
  return `<div class="lg-pair"><div><p class="lg-head">Free page reporting</p>${a}</div><div><p class="lg-head">A balloon</p>${b}</div></div>
<p class="lg-key"><i class="lg-guest"></i> in use, by the guest's count <i class="lg-host"></i> held by its process on the host</p>`;
}

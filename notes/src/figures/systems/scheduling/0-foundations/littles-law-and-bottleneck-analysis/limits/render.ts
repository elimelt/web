// Markup: two panels against the number of clients. In each, straight limits
// computed from the settings, the exact model (MVA), and the test server's dots.

import { MEASURED, alone, cap, cpuCap, ioCap, knee, leastR, mostX, mva, network, type Settings } from "./model.ts";
import { SERVER } from "./measured.ts";

export const W = 350;
export const H = 262;
const LEFT = 34;
const RIGHT = 8;
const TOP = 26;
const BOTTOM = 34;
export const N = 24;
/** One scale for every setting; what goes past it leaves the drawing. */
export const TOPS = { x: 900, r: 60 };

const px = (n: number): number => LEFT + (n / N) * (W - LEFT - RIGHT);
const py = (v: number, top: number): number => H - BOTTOM - (v / top) * (H - TOP - BOTTOM);
const at = (n: number, v: number, top: number): string => `${px(n).toFixed(1)} ${py(v, top).toFixed(1)}`;
const perSecond = (x: number): string => String(Math.round(x * 1000));
/** The settings a recorded sweep was made with, apart from the pool's size. */
const recorded = (s: Settings): boolean => s.cpu === MEASURED.cpu && s.io === MEASURED.io;

function frame(top: number, step: number, title: string): string {
  let out = `<text class="lll-title" x="0" y="13">${title}</text>`;
  for (let v = 0; v <= top; v += step) out += `<line class="lll-grid" x1="${LEFT}" x2="${W - RIGHT}" y1="${py(v, top).toFixed(1)}" y2="${py(v, top).toFixed(1)}"/><text class="lll-tick" x="${LEFT - 5}" y="${(py(v, top) + 4).toFixed(1)}" text-anchor="end">${v}</text>`;
  for (const n of [4, 8, 12, 16, 20, 24]) out += `<text class="lll-tick" x="${px(n).toFixed(1)}" y="${H - BOTTOM + 16}" text-anchor="middle">${n}</text>`;
  return `${out}<text class="lll-tick" x="${(LEFT + W - RIGHT) / 2}" y="${H - 3}" text-anchor="middle">clients</text>`;
}

function dots(s: Settings, value: 1 | 4, top: number): string {
  return Object.entries(SERVER)
    .map(([workers, rows]) => {
      const now = recorded(s) && Number(workers) === s.ioWorkers;
      // The other pool's dots stay out of sight until its setting asks for them.
      if (!now && Number(workers) !== MEASURED.ioWorkers) return "";
      return rows
        .filter((r) => r[value] <= top)
        .map((r) => {
          const range = now ? `<line class="lll-range" x1="${px(r[0]).toFixed(1)}" x2="${px(r[0]).toFixed(1)}" y1="${py(r[value + 1], top).toFixed(1)}" y2="${py(Math.min(top, r[value + 2]), top).toFixed(1)}"/>` : "";
          return `${range}<circle class="${now ? "lll-dot" : "lll-ghost"}" cx="${px(r[0]).toFixed(1)}" cy="${py(r[value], top).toFixed(1)}" r="${now ? 3.2 : 2.4}"/>`;
        })
        .join("");
    })
    .sort((a) => (a.includes("lll-dot") ? 1 : -1))
    .join("");
}

const line = (cls: string, points: string[]): string => `<path class="${cls}" d="M${points.join("L")}"/>`;

/** A stage's ceiling, solid where it is the lower one. */
function ceiling(key: "cpu" | "io", s: Settings): string {
  const mine = key === "cpu" ? cpuCap(s) : ioCap(s);
  const x = mine * 1000;
  const name = key === "cpu" ? "CPU" : "I/O";
  if (x > TOPS.x) return `<text class="lll-name lll-${key}-text" x="${W - RIGHT}" y="13" text-anchor="end">${name} ${perSecond(mine)} ↑</text>`;
  const other = key === "cpu" ? ioCap(s) : cpuCap(s);
  // The name stands on its line, just right of where nobody-waits crosses it: the curve is lower there,
  // and the dots come close only further on. If the other line is close above, this name goes beside its name.
  const near = other > mine && (other - mine) * 1000 < 70;
  const y = py(near ? other * 1000 : x, TOPS.x) - 5;
  const from = Math.min(N - 9, (near ? other : mine) * (alone(s) + s.think) + 3.2) + (near ? 4.5 : 0);
  return `${line(`lll-cap lll-${key}${mine <= cap(s) ? "" : " lll-off"}`, [at(0, x, TOPS.x), at(N, x, TOPS.x)])}<text class="lll-name lll-${key}-text" x="${px(from).toFixed(1)}" y="${y.toFixed(1)}">${name} ${perSecond(mine)}</text>`;
}

/** The part of a straight line from (n0, v0) to (n1, v1) that is under the top of the drawing. */
function clip(n0: number, v0: number, n1: number, v1: number, top: number): string[] {
  const n = v1 > top ? n0 + ((top - v0) / (v1 - v0)) * (n1 - n0) : n1;
  return [at(n0, v0, top), at(n, Math.min(v1, top), top)];
}

export function xSvg(s: Settings): string {
  const slope = 1000 / (alone(s) + s.think);
  const curve = mva(network(s), N).map((p) => at(p.n, p.x * 1000, TOPS.x));
  return `${frame(TOPS.x, 300, "Requests a second")}
${line("lll-free", clip(0, 0, N, N * slope, TOPS.x))}
${ceiling("io", s)}${ceiling("cpu", s)}
${line("lll-model", [at(0, 0, TOPS.x), ...curve])}${dots(s, 1, TOPS.x)}`;
}

export function rSvg(s: Settings): string {
  const key = cpuCap(s) <= ioCap(s) ? "cpu" : "io";
  const curve = mva(network(s), N).filter((p) => p.r <= TOPS.r).map((p) => at(p.n, p.r, TOPS.r));
  const from = s.think * cap(s); // where the full stage's line starts, at 0 ms
  return `${frame(TOPS.r, 20, "Response time, ms")}
${line("lll-free", [at(0, alone(s), TOPS.r), at(N, alone(s), TOPS.r)])}
${line(`lll-cap lll-${key}`, clip(from, 0, N, N / cap(s) - s.think, TOPS.r))}
<text class="lll-name" x="${W - RIGHT}" y="${(py(alone(s), TOPS.r) + 14).toFixed(1)}" text-anchor="end">no waiting ${alone(s).toFixed(1)}</text>
${line("lll-model", curve)}${dots(s, 4, TOPS.r)}`;
}

export function keyHtml(s: Settings): string {
  const now = recorded(s) && SERVER[s.ioWorkers] !== undefined;
  const item = (cls: string, text: string): string => `<span><i class="lll-k-${cls}"></i>${text}</span>`;
  return [
    now ? item("dot", "measured, median and range of 3 runs") : "",
    now && s.ioWorkers === MEASURED.ioWorkers ? "" : item("ghost", `measured with ${MEASURED.ioWorkers} I/O workers, 5.14 and 2.14 ms`),
    item("model", "computed, with waiting"),
    item("free", "bound without waiting"),
    item("cap", "bound of a stage that is always busy"),
  ].join("");
}

export function tellHtml(s: Settings): string {
  const model = mva(network(s), N);
  const cell = (n: number): string => {
    const p = model[n - 1];
    return `<span><b>${n} clients</b> ${perSecond(p.x)} a second, ${p.r.toFixed(1)} ms</span>`;
  };
  return `${cell(3)}${cell(8)}${cell(N)}`;
}

const slider = (name: string, key: string, label: string, min: number, max: number, value: number): string =>
  `<label class="lll-slide lll-${key}-side"><span>${label} <output data-part="${name}-out">${value.toFixed(2)} ms</output></span><input type="range" name="${name}" min="${min}" max="${max}" step="0.01" value="${value}" disabled></label>`;

export const spoken = (s: Settings): string => `Limits: ${perSecond(mostX(s, N))} requests a second at ${N} clients, at least ${leastR(s, N).toFixed(1)} ms. The lines cross at ${knee(s).toFixed(1)} clients.`;

export function render(): string {
  const s = MEASURED;
  return `<div class="lll-set">
${slider("cpu", "cpu", "CPU, one worker", 1.14, 4, s.cpu)}
${slider("io", "io", "I/O, each request", 2, 8, s.io)}
<fieldset data-part="pool"><legend>I/O workers</legend>${[1, 2, 3, 4].map((n) => `<label><input type="radio" name="lll-pool" value="${n}"${n === s.ioWorkers ? " checked" : ""} disabled> ${n}</label>`).join("")}</fieldset>
</div>
<div class="lll-panels"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Throughput against clients" data-part="x">${xSvg(s)}</svg><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Response time against clients" data-part="r">${rSvg(s)}</svg></div>
<p class="lll-key" data-part="key">${keyHtml(s)}</p>
<p class="lll-tell"><em>Computed</em><span data-part="tell" aria-live="polite">${tellHtml(s)}</span></p>`;
}

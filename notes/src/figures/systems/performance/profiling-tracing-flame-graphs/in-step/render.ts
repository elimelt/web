// The first second of the program, folded: each cycle is a line of the picture,
// so a sampler in step with the program leaves an upright row of dots.

import { CYCLE, MAX_RATE, MIN_RATE, PHASE_A, places, ticks } from "./model.ts";

export interface State {
  rate: number;
  start: number;
}
export const OPENING: State = { rate: 100, start: 0.5 };

const [W, H, X0, Y0] = [360, 214, 34, 20];
const x = (ms: number): number => X0 + (ms / CYCLE) * (W - X0 - 4);
const y = (cycle: number): number => Y0 + 4 + cycle * 1.84;

export function dots({ rate, start }: State): string {
  return ticks(rate, start)
    .map((t) => `<circle class="${t.inA ? "is-a" : "is-b"}" cx="${x(t.at).toFixed(2)}" cy="${y(t.cycle).toFixed(2)}" r="1.7"/>`)
    .join("");
}

export function verdict({ rate, start }: State): string {
  const t = ticks(rate, start);
  const a = t.filter((v) => v.inA).length;
  const n = places(rate);
  const where = n === 1 ? "Every sample falls at the same point of the cycle." : `The samples fall at ${n} different points of the cycle.`;
  return `<b>The profile gives phase_a ${Math.round((100 * a) / t.length)}%.</b> Its true share is ${(100 * PHASE_A) / CYCLE}%. ${where}`;
}

const slider = (name: string, label: string, min: number, max: number, step: number, value: number, unit: string): string =>
  `<label><span>${label}</span><input type="range" name="${name}" min="${min}" max="${max}" step="${step}" value="${value}" disabled><output data-part="${name}-out">${value} ${unit}</output></label>`;

export function render(s: State = OPENING): string {
  const label = (ms: number) => `<text x="${x(ms)}" y="${H + 12}" text-anchor="${ms === CYCLE ? "end" : "middle"}">${ms}${ms === CYCLE ? " ms" : ""}</text>`;
  return `<svg viewBox="0 0 ${W} ${H + 16}" role="img" aria-label="Where in the program’s ten-millisecond cycle each sample falls, for one second">
<rect class="is-band" x="${x(0)}" y="${Y0}" width="${x(PHASE_A) - x(0)}" height="${H - Y0}"/><rect class="is-rest" x="${x(PHASE_A)}" y="${Y0}" width="${x(CYCLE) - x(PHASE_A)}" height="${H - Y0}"/>
<text class="is-name" x="${x(PHASE_A / 2)}" y="13" text-anchor="middle">phase_a</text><text class="is-name" x="${x((PHASE_A + CYCLE) / 2)}" y="13" text-anchor="middle">everything else</text>
<text x="0" y="${Y0 + 9}">0 s</text><text x="0" y="${H - 1}">1 s</text>${[0, 2, 4, 6, 8, CYCLE].map(label).join("")}
<g data-part="dots">${dots(s)}</g></svg>
<p class="is-verdict" data-part="verdict" aria-live="polite">${verdict(s)}</p>
<div class="is-controls">${slider("rate", "Samples per second", MIN_RATE, MAX_RATE, 1, s.rate, "Hz")}${slider("start", "Started at", 0, 9.9, 0.1, s.start, "ms")}</div>`;
}

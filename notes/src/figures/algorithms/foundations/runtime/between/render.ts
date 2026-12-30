// A drawing of grow(n), a staircase that never leaves the band from n to 2n.

import { PROGRAMS } from "../five-programs/model.ts";

const grow = PROGRAMS.find((p) => p.name === "grow")!;
const [W, H, LEFT, TOP, RIGHT, BOTTOM] = [480, 262, 34, 12, 92, 40];
const [N, T] = [80, 160];
const x = (n: number): number => LEFT + (n / N) * (W - LEFT - RIGHT);
const y = (t: number): number => H - BOTTOM - (t / T) * (H - TOP - BOTTOM);
const at = (n: number, t: number): string => `${x(n).toFixed(1)} ${y(t).toFixed(1)}`;

/** The corners of the staircase: [n, grow(n)] wherever it jumps, and at the end. */
export function stairs(): [number, number][] {
  const points: [number, number][] = [[1, grow.count(1)]];
  for (let n = 2; n <= N; n++) {
    const [before, now] = [grow.count(n - 1), grow.count(n)];
    if (now !== before) points.push([n, before], [n, now]);
  }
  points.push([N, grow.count(N)]);
  return points;
}

export function render(): string {
  const ticksX = [16, 32, 64].map((n) => `<path class="bt-tick" stroke="currentColor" d="M${at(n, 0)}v5"/><text x="${x(n)}" y="${y(0) + 20}" text-anchor="middle">${n}</text>`).join("");
  const ticksY = [63, 127].map((t) => `<text x="${LEFT - 6}" y="${y(t) + 5}" text-anchor="end">${t}</text><path class="bt-tick" stroke="currentColor" d="M${at(0, t)}h-4"/>`).join("");
  const end = x(N) + 8;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="The steps of grow for n from 1 to ${N}. They jump at every power of two, and stay between a line of height n and a line of height 2n.">
<path class="bt-band" fill="currentColor" fill-opacity="0.05" d="M${at(0, 0)}L${at(N, 2 * N)}V${y(N)}Z"/>
<path class="bt-line" fill="none" stroke="currentColor" stroke-dasharray="5 4" d="M${at(0, 0)}L${at(N, 2 * N)}M${at(0, 0)}L${at(N, N)}"/>
<path class="bt-axis" fill="none" stroke="currentColor" d="M${at(0, 0)}H${x(N)}M${at(0, 0)}V${y(T)}"/>
${ticksX}${ticksY}
<path class="bt-stairs" fill="none" stroke="currentColor" stroke-width="2.5" d="M${stairs().map(([n, t]) => at(n, t)).join("L")}"/>
<text x="${end}" y="${y(2 * N) + 6}">2 · n</text>
<text class="bt-name" x="${end}" y="${y(grow.count(N)) + 5}">grow(n)</text>
<text x="${end}" y="${y(N) + 5}">1 · n</text>
<text x="${end}" y="${y(0) + 20}">n</text>
</svg>`;
}

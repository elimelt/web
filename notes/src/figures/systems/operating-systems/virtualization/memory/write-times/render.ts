// A still: the time of one write to each of 64 pages copied from eight
// programs, on a log scale. times.json comes from run_guess.py.

import data from "./times.json" with { type: "json" };

export const NS = data.ns as Record<string, number[]>;
const NAME: Record<string, string> = { "vim.basic": "vim" };
const [LOW, HIGH] = [20, 6000];
export const at = (ns: number): number => (Math.log(Math.min(HIGH, Math.max(LOW, ns)) / LOW) / Math.log(HIGH / LOW)) * 100;
const f = (x: number): string => String(Math.round(x * 100) / 100);
/** Slower than this can only be a fault and a copy; the slowest plain store in every run was faster. */
export const SLOW = 1500;
export const slow = (name: string): number => NS[name].filter((n) => n > SLOW).length;

export function render(): string {
  const ticks = [[30, "30 ns"], [100, "100"], [300, "300"], [1000, "1,000"], [3000, "3,000"]] as const;
  const rows = Object.entries(NS).map(([name, times]) => {
    const dots = times.map((n, i) => `<i style="left:${f(at(n))}%;top:${12 + ((i * 37) % 64) * 1.2}%"></i>`).join("");
    const middle = [...times].sort((a, b) => a - b)[32];
    return `<div class="wt-row"><span>${NAME[name] ?? name}</span><span class="wt-dots" role="img" aria-label="${middle} ns in the middle, ${slow(name)} of 64 writes above ${SLOW} ns">${dots}</span></div>`;
  });
  return `<p class="wt-top">Time of one write to each of 64 pages copied from the program</p>${rows.join("")}
<div class="wt-row wt-axis" aria-hidden="true"><span></span><span class="wt-dots">${ticks.map(([n, s]) => `<small style="left:${f(at(n))}%">${s}</small>`).join("")}</span></div>`;
}

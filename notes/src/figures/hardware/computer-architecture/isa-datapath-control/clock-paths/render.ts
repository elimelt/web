import { CYCLE, LONGEST, PATHS, type Part, time } from "./model.ts";

/** Both drawings share one scale: the load in short cycles is the longest bar. */
const SCALE = CYCLE * 5;
const pc = (ps: number) => `${(100 * ps) / SCALE}%`;
const busy = (s: Part) => `<i style="width: ${pc(s.ps)}">${s.name}</i>`;
const idle = (ps: number) => (ps ? `<i class="idle" style="width: ${pc(ps)}"></i>` : "");

export function render(clock: "long" | "short"): string {
  const rows = PATHS.map(([name, parts]) => {
    const bar = clock === "long" ? parts.map(busy).join("") + idle(LONGEST - time(parts)) : parts.map((s) => busy(s) + idle(CYCLE - s.ps)).join("");
    const total = clock === "long" ? time(parts) : parts.length * CYCLE;
    return `<div class="row"><code>${name}</code><div class="bar">${bar}</div><b>${total} ps</b></div>`;
  }).join("");
  const period = clock === "long" ? LONGEST : CYCLE;
  const ticks = Array.from({ length: Math.floor(SCALE / period) + 1 }, (_, i) => `<u style="left: ${pc(i * period)}"></u>`).join("");
  return `<div class="rows"><div class="ticks" aria-hidden="true">${ticks}</div>${rows}</div><p>${clock === "long" ? "Parts used, in picoseconds. Hatched: waiting for the clock, which ticks at the vertical lines." : "The same parts, one per cycle of 200 ps."}</p>`;
}

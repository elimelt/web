// Markup: the instructions down the side, time across. The chart is HTML, so its words keep their size.

import { difference, NAMES, times, verdict, WORK, type Fences } from "./model.ts";

export const START: Fences = { a: true, b: true, c: true };
const SPAN = 250;
const pc = (v: number): string => `${((100 * v) / SPAN).toFixed(2)}%`;

/** Left edge and width of everything that moves, by the name of the part. */
export function places(f: Fences): Record<string, { left: string; width: string; show: boolean }> {
  const t = times(f);
  const at = (range: [number, number] | undefined) => ({ left: pc(range?.[0] ?? 0), width: pc(range ? range[1] - range[0] : 0), show: !!range });
  return {
    work: at(t.work),
    span: at([t.t0, t.t1]),
    t0: at([t.t0, t.t0]),
    t1: at([t.t1, t.t1]),
    ...Object.fromEntries(NAMES.map((n) => [`wait-${n}`, at(t.waits[n])])),
  };
}

export const result = (f: Fences): string => `<b>t1 − t0 = ${difference(f)} ticks</b>, and the timed work takes ${WORK}. ${verdict(f)}`;

export function render(): string {
  const p = places(START);
  const part = (name: string, kind: string, words = ""): string =>
    `<i class="${kind}" data-part="${name}" style="left:${p[name].left};width:${p[name].width}"${p[name].show ? "" : " hidden"}>${words}</i>`;
  const row = (label: string, inside: string): string => `<div class="bf-row"><span class="bf-code">${label}</span><span class="bf-track">${inside}</span></div>`;
  const fence = (n: (typeof NAMES)[number], where: string): string =>
    `<div class="bf-row bf-fence"><button type="button" name="${n}" aria-pressed="${START[n]}" aria-label="lfence ${where}" disabled>lfence</button><span class="bf-track">${part(`wait-${n}`, "bf-wait")}</span></div>`;
  return `<div class="bf-chart">
<div class="bf-over" aria-hidden="true">${part("span", "bf-span")}</div>
${row("earlier work", `<i class="bf-bar bf-earlier" style="left:0;width:${pc(99)}"></i>`)}
${fence("a", "before the first reading")}
${row("t0 = rdtsc", part("t0", "bf-mark", "t0"))}
${fence("b", "after the first reading")}
${row("timed work", part("work", "bf-bar bf-work"))}
${fence("c", "before the second reading")}
${row("t1 = rdtsc", part("t1", "bf-mark", "t1"))}
<div class="bf-row bf-axis" aria-hidden="true"><span></span><span class="bf-track">${[0, 50, 100, 150, 200].map((v) => `<em style="left:${pc(v)}">${v}</em>`).join("")}</span></div>
</div>
<p class="bf-result" data-part="result" aria-live="polite">${result(START)}</p>`;
}

// A program's resident memory after it gave back three quarters of 128 MB, second by second
// (sparse-runs.jsonl, Linux 7.4, enabled=always). Both lines are steps because khugepaged
// works in rounds of ten seconds.

/** [second, MB] at every change. */
export const DEFAULT: [number, number][] = [[-8, 128.7], [0, 32.7], [10, 44.7], [20, 56.7], [31, 68.7], [41, 80.7], [51, 92.7], [61, 104.7], [71, 116.7], [81, 122.7], [82, 128.7]];
export const NEVER_FILL: [number, number][] = [[-8, 128.7], [0, 32.7]];
const END = 100;
const TOP = 140;
const x = (s: number): number => (100 * (s + 8)) / (END + 8);
const y = (mb: number): number => 100 - (100 * mb) / TOP;

function steps(points: [number, number][]): string {
  let d = "";
  points.forEach(([s, mb], i) => {
    d += i ? `H${x(s).toFixed(2)}V${y(mb).toFixed(2)}` : `M${x(s).toFixed(2)} ${y(mb).toFixed(2)}`;
  });
  return `${d}H${x(END)}`;
}
const at = (s: number, mb: number): string => `left:${x(s).toFixed(1)}%;top:${y(mb).toFixed(1)}%`;

export const render = (): string => `<p class="hg-title">Resident memory of the program, MB</p>
<div class="hg-plot" role="img" aria-label="Resident memory falls from 128 to 33 MB when the program gives memory back. With max_ptes_none at 511 it climbs back to 128 MB within 82 seconds, 12 MB every ten seconds. With max_ptes_none at 0 it stays at 33 MB. The machine's free memory stays 120 to 130 MB lower than before throughout.">
<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
<path class="hg-grid" d="M0 ${y(0)}H100M0 ${y(64)}H100M0 ${y(128)}H100"/>
<path class="hg-zero" d="${steps(NEVER_FILL)}"/>
<path class="hg-line" d="${steps(DEFAULT)}"/>
</svg>
<span class="hg-y" style="top:${y(128)}%">128</span><span class="hg-y" style="top:${y(64)}%">64</span><span class="hg-y" style="top:${y(0)}%">0</span>
<span class="hg-note" style="${at(2, 26)}">gives back 96 MB</span>
<span class="hg-note hg-a" style="${at(3, 118)}">max_ptes_none = 511</span>
<span class="hg-note hg-b" style="${at(50, 50)}">max_ptes_none = 0</span>
</div>
<div class="hg-x" aria-hidden="true">${[0, 20, 40, 60, 80, 100].map((s) => `<span style="left:${x(s).toFixed(1)}%">${s}${s ? "" : " s"}</span>`).join("")}</div>`;

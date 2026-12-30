// Recorded: a program's own count of its writes, before and after post-copy
// moved the machine under it. data.json: seconds and writes since its last
// line on the old host.

import data from "./data.json" with { type: "json" };

const rows = data as [number, number][];
const W = 480;
const H = 232;
const X0 = 40;
const X1 = 470;
const Y0 = 190;
const Y1 = 24;
const RATE = 12000;
const x = (t: number): number => X0 + ((X1 - X0) * (t + 2)) / 10;
const y = (k: number): number => Y0 - ((Y0 - Y1) * (k + 24)) / 120;
const n = (v: number): string => v.toFixed(1);

/** The stretch on the new host before the program caught up. */
export function crawl(): { seconds: number; writes: number; due: number; burst: number } {
  let at = 1;
  for (let i = 1; i < rows.length; i++) if (rows[i][1] - rows[i - 1][1] > rows[at][1] - rows[at - 1][1]) at = i;
  const [seconds, writes] = rows[at - 1];
  return { seconds, writes, due: seconds * RATE, burst: rows[at][1] - writes };
}

export function render(): string {
  const c = crawl();
  const shown = rows.filter((r) => r[0] >= -2 && r[0] <= 8);
  const grid = [0, 40, 80].map((k) => `<line class="cr-grid" x1="${X0}" x2="${X1}" y1="${n(y(k))}" y2="${n(y(k))}"/><text x="${X0 - 6}" y="${n(y(k) + 4)}" text-anchor="end">${k ? `${k}k` : 0}</text>`).join("");
  const ticks = [-2, 0, 2, 4, 6, 8].map((t) => `<text x="${n(x(t))}" y="${Y0 + 17}" text-anchor="middle">${String(t).replace("-", "−")}</text>`).join("");
  const label = `Writes done against time. 12,000 a second until the switch, then ${c.writes} in ${c.seconds.toFixed(1)} seconds, then a jump of ${Math.round(c.burst / 1000)} thousand and 12,000 a second again.`;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}"><text x="0" y="11">writes the program has done since the switch</text>${grid}${ticks}
<line class="cr-due" x1="${n(x(0))}" y1="${n(y(0))}" x2="${n(x(c.seconds))}" y2="${n(y(c.due / 1000))}"/><text class="cr-name" x="${n(x(3.5))}" y="${n(y(58))}" text-anchor="end">had it not moved</text>
<polyline points="${shown.map((r) => `${n(x(r[0]))},${n(y(r[1] / 1000))}`).join(" ")}"/>
<text class="cr-name cr-real" x="${n(x(c.seconds / 2))}" y="${n(y(0) + 18)}" text-anchor="middle">${c.writes} writes in ${c.seconds.toFixed(1)} s</text>
<text x="${X1}" y="${H - 6}" text-anchor="end">seconds since the switch</text></svg>
<p class="cr-caption">Recorded inside the guest, which writes at 12,000 a second by its own clock.</p>`;
}

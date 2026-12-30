// Recorded: what QEMU said was left, over one minute at 12,000 writes a second
// and a limit of 300 ms. data.json: seconds, megabytes, passes (run 1 of 3).

import data from "./data.json" with { type: "json" };

type Row = [number, number, number];
const rows = data as Row[];
const W = 480;
const H = 220;
const X0 = 40;
const X1 = 470;
const Y0 = 178;
const Y1 = 26;
const FROM = 9.2;
const x = (t: number): number => X0 + ((X1 - X0) * (t - FROM)) / (60 - FROM);
const y = (mb: number): number => Y0 - ((Y0 - Y1) * mb) / 250;
const n = (v: number): string => v.toFixed(1);
/** 300 ms at the 32 MiB/s cap, in MB. */
export const ENOUGH = 0.3 * 32 * 1.048576;

/** What was left just after each look at the log, and just before it. */
export function looks(): { after: number[]; before: number[] } {
  const after: number[] = [];
  const before: number[] = [];
  rows.forEach((r, i) => {
    if (!i || r[2] === rows[i - 1][2]) return;
    after.push(r[1]);
    before.push(rows[i - 1][1]);
  });
  return { after, before };
}

export function render(): string {
  const shown = rows.filter((r) => r[0] > FROM);
  const grid = [0, 100, 200].map((v) => `<line class="rm-grid" x1="${X0}" x2="${X1}" y1="${n(y(v))}" y2="${n(y(v))}"/><text x="${X0 - 6}" y="${n(y(v) + 4)}" text-anchor="end">${v}</text>`).join("");
  const ticks = [10, 20, 30, 40, 50, 60].map((t) => `<text x="${n(x(t))}" y="${Y0 + 17}" text-anchor="middle">${t}</text>`).join("");
  const label = "MB remaining, recorded from 9 to 60 seconds. It starts at 219 MB and falls in a straight line to about 10 MB eleven times. Each time it jumps back up, to 183 MB at first and to about 139 MB at the end.";
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}"><text x="0" y="12">MB “remaining”</text>${grid}${ticks}
<line class="rm-enough" x1="${X0}" x2="${X1}" y1="${n(y(ENOUGH))}" y2="${n(y(ENOUGH))}"/>
<polyline points="${shown.map((r) => `${n(x(r[0]))},${n(y(r[1]))}`).join(" ")}"/>
<text x="${X1}" y="${H - 6}" text-anchor="end">seconds of migration</text></svg>
<p class="rm-caption"><i></i>10 MB, little enough for a stop of 300 ms. Recorded from <code>query-migrate</code> after the first pass over memory, at 12,000 writes a second.</p>`;
}

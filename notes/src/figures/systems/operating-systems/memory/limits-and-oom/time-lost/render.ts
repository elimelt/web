// Three readings of the same minute, over the part of the file that the program uses.

import recorded from "./recorded.json" with { type: "json" };

/** For each run and each 2 s: MB in use, MB charged, % of the time waited for memory, % waited for the disk, thousand lookups a second. */
export const runs: number[][][] = recorded;

const W = 480, X0 = 48, X1 = 474, H = 70, GAP = 44;
export const PANELS = [
  { name: "memory charged to the group", col: 1, max: 128, top: "128 MB", cls: "used" },
  { name: "time lost waiting for memory", col: 2, max: 50, top: "50%", cls: "lost" },
  { name: "lookups finished per second", col: 4, max: 120, top: "120,000", cls: "done" },
];
const x = (mb: number) => X0 + ((mb - 60) / 120) * (X1 - X0);
const n = (v: number) => (Math.round(v * 10) / 10).toString();

export function render(): string {
  const panels = PANELS.map((p, i) => {
    const top = 22 + i * (H + GAP);
    const y = (v: number) => top + H * (1 - Math.min(1, v / p.max));
    const paths = runs.map((r) => `<path class="tl-${p.cls}" d="${r.map((row, k) => `${k ? "L" : "M"}${n(x(row[0]))} ${n(y(row[p.col]))}`).join("")}"/>`).join("");
    return `<text class="tl-name" x="${X0}" y="${top - 9}">${p.name}</text><path class="tl-axis" d="M${X0} ${top}V${top + H}H${X1}"/><text x="${X0 - 5}" y="${top + 5}" text-anchor="end">${p.top}</text><text x="${X0 - 5}" y="${top + H + 3}" text-anchor="end">0</text>${paths}`;
  }).join("");
  const bottom = 22 + 2 * (H + GAP) + H;
  const ticks = [60, 90, 120, 150, 180].map((m) => `<text x="${n(x(m))}" y="${bottom + 16}" text-anchor="${m === 180 ? "end" : "middle"}">${m}${m === 180 ? " MB" : ""}</text>`).join("");
  return `<svg viewBox="0 0 ${W} ${bottom + 38}" role="img" aria-label="As the part of a file in use grows from 60 to 180 MB under a limit of 128 MB, the memory charged stays at the limit. Once the part in use no longer fits, the time lost rises from almost zero to about 40%, and lookups per second fall to about a third.">${panels}<line class="tl-limit" x1="${n(x(128))}" x2="${n(x(128))}" y1="22" y2="${bottom}"/>${ticks}<text x="${X1}" y="${bottom + 33}" text-anchor="end">part of the file in use</text></svg>`;
}

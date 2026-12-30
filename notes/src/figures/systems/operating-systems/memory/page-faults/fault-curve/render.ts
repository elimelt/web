// A still plot: faults of `sort` against frames, on a log scale. Drawn twice,
// so that the letters keep their size on a phone.
import { LRU, OPT } from "./data.ts";

function plot(width: number, name: string): string {
  const [left, right, top, bottom] = [44, 14, 12, 34];
  const height = 300;
  const x = (frames: number) => left + ((frames - 1) / (LRU.length - 1)) * (width - left - right);
  const y = (faults: number) => top + ((6 - Math.log10(faults)) / 3.5) * (height - top - bottom);
  const line = (d: number[]) => d.map((v, i) => `${i ? "L" : "M"}${x(i + 1).toFixed(1)} ${y(v).toFixed(1)}`).join("");
  const dots = (d: number[], c: string) => d.map((v, i) => `<circle class="${c}" cx="${x(i + 1).toFixed(1)}" cy="${y(v).toFixed(1)}" r="2.6"/>`).join("");
  const rows = [["1M", 1e6], ["100k", 1e5], ["10k", 1e4], ["1k", 1e3]] as const;
  const say = (n: number, v: number, dx: number, dy: number, anchor: string) => `<text class="fc-say" x="${x(n) + dx}" y="${y(v) + dy}" text-anchor="${anchor}">${v.toLocaleString("en-US")}</text>`;
  return `<svg class="${name}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Faults of sort against frames of memory. LRU falls slowly to 27,289 faults with 10 frames, then to 3,729 with 11. The best possible lies below it everywhere, at 7,981 with 10 frames and 3,001 with 11.">
${rows.map(([label, v]) => `<path class="fc-grid" d="M${left} ${y(v).toFixed(1)}H${width - right}"/><text x="${left - 8}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${label}</text>`).join("")}
${[1, 5, 10, 15, 20].map((n) => `<text x="${x(n).toFixed(1)}" y="${height - 14}" text-anchor="middle">${n}</text>`).join("")}
<path class="fc-opt" fill="none" stroke="gray" d="${line(OPT)}"/>${dots(OPT, "fc-opt-dot")}
<path class="fc-lru" fill="none" stroke="black" d="${line(LRU)}"/>${dots(LRU, "fc-lru-dot")}
${say(10, LRU[9], 9, -5, "start")}${say(11, LRU[10], 10, -6, "start")}
<text class="fc-name" x="${x(6) + 6}" y="${y(LRU[5]) - 10}">LRU</text><text class="fc-name fc-name-opt" x="${x(6) - 6}" y="${y(OPT[5]) + 24}" text-anchor="end">best possible</text>
</svg>`;
}

export const render = (): string => `<p class="fc-top">Faults in a million references of <code>sort</code>, by frames of memory</p>${plot(656, "fc-wide")}${plot(342, "fc-narrow")}`;

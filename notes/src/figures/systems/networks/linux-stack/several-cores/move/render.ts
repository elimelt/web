// Two recorded changes of CPU: when each packet of one flow was worked on.
import { count } from "#lib/format.ts";
import data from "./data.json" with { type: "json" };

const W = 320;
const H = 210;
const FROM = -600; // microseconds around the change
const TO = 1400;
const x = (us: number): number => ((us - FROM) / (TO - FROM)) * W;

type Shown = (typeof data.shown)[number];

function panel(s: Shown, title: string, words: string): string {
  const [old, next] = s.cpus;
  const top = Math.max(...s.cpus.flatMap((c) => c.points.map((p) => p[1])));
  const y = (seq: number): number => H - 8 - (seq / top) * (H - 26);
  const line = (points: number[][]): string => points.map(([us, seq]) => `${x(us).toFixed(1)},${y(seq).toFixed(1)}`).join(" ");
  const start = next.points[0];
  const end = old.points[old.points.length - 1];
  const both = s.late ? `<rect class="cm-both" x="${x(start[0]).toFixed(1)}" y="0" width="${(x(end[0]) - x(start[0])).toFixed(1)}" height="${H}"/>` : "";
  const label = (p: number[], text: string, dx: number, dy: number, anchor: string, cls: string): string =>
    `<text class="${cls}" x="${(x(p[0]) + dx).toFixed(1)}" y="${(y(p[1]) + dy).toFixed(1)}" text-anchor="${anchor}">${text}</text>`;
  const mid = (points: number[][], at: number): number[] => points[Math.floor(points.length * at)];
  return `<figure><figcaption>${title}</figcaption>
<svg viewBox="0 0 ${W} ${H + 18}" role="img" aria-label="${title}: ${words}">
${both}<line class="cm-change" x1="${x(0)}" x2="${x(0)}" y1="0" y2="${H}"/><line class="cm-base" x1="0" x2="${W}" y1="${H}" y2="${H}"/>
<polyline class="cm-old" points="${line(old.points)}"/><polyline class="cm-next" points="${line(next.points)}"/>
${label(mid(old.points, 0.12), "CPU 1", 8, 14, "start", "cm-old")}${label(mid(next.points, 0.55), "CPU 2", -8, -6, "end", "cm-next")}
<text class="cm-axis" x="4" y="12">packet number</text>
<text x="${x(0)}" y="${H + 14}" text-anchor="middle">change</text><text x="${W}" y="${H + 14}" text-anchor="end">1.4 ms later</text>
</svg><p>${words}</p></figure>`;
}

export function render(): string {
  const [half, over] = data.shown;
  return `${panel(half, "Half of what a CPU can do", "CPU 1 has nothing left when CPU 2 takes over.")}
${panel(over, "One and a half times as much", `For 0.9 ms both work on the flow, and ${count(over.late)} old packets come out behind newer ones. CPU 1’s line steps where a run of packets was dropped, because its queue was full.`)}`;
}

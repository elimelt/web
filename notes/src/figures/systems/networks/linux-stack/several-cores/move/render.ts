// Two recorded changes of CPU: when each packet of one flow was worked on.
import { count } from "#lib/format.ts";
import data from "./data.json" with { type: "json" };

const W = 320;
const H = 210;
const FROM = -600; // microseconds around the change
const TO = 1400;
const x = (us: number): number => ((us - FROM) / (TO - FROM)) * W;

type Shown = (typeof data.shown)[number];

interface Label { cpu: number; at: number; text: string; dx: number; dy: number; anchor: "start" | "end"; cls: string }

function panel(s: Shown, title: string, words: string, labels: Label[]): string {
  const [old, next] = s.cpus;
  const top = Math.max(...s.cpus.flatMap((c) => c.points.map((p) => p[1])));
  const y = (seq: number): number => H - 8 - (seq / top) * (H - 32);
  const line = (points: number[][]): string => points.map(([us, seq]) => `${x(us).toFixed(1)},${y(seq).toFixed(1)}`).join(" ");
  const start = next.points[0][0];
  const end = old.points[old.points.length - 1][0];
  const late = old.points.filter(([us]) => us >= start); // CPU 1 still has these when CPU 2 is past them
  const band = s.late ? `<rect class="cm-both" x="${x(start).toFixed(1)}" y="0" width="${(x(end) - x(start)).toFixed(1)}" height="${H}"/>` : "";
  const names = labels
    .map((l) => {
      const [us, seq] = s.cpus[l.cpu].points.reduce((a, b) => (Math.abs(b[0] - l.at) < Math.abs(a[0] - l.at) ? b : a));
      return `<text class="${l.cls}" x="${(x(us) + l.dx).toFixed(1)}" y="${(y(seq) + l.dy).toFixed(1)}" text-anchor="${l.anchor}">${l.text}</text>`;
    })
    .join("");
  return `<figure><figcaption>${title}</figcaption>
<svg viewBox="0 0 ${W} ${H + 20}" role="img" aria-label="${title} ${words}">
${band}<line class="cm-change" x1="${x(0)}" x2="${x(0)}" y1="0" y2="${H}"/><line class="cm-base" x1="0" x2="${W}" y1="${H}" y2="${H}"/>
<polyline class="cm-old" points="${line(old.points)}"/>${s.late ? `<polyline class="cm-late" points="${line(late)}"/>` : ""}<polyline class="cm-next" points="${line(next.points)}"/>
${names}
<text x="4" y="12">packet number</text>
<text x="${x(0)}" y="${H + 14}" text-anchor="middle">change</text><text x="${W}" y="${H + 14}" text-anchor="end">1.4 ms later</text>
</svg><p>${words}</p></figure>`;
}

export function render(): string {
  const [half, over] = data.shown;
  return `${panel(half, "The flow needs half of a CPU.", "CPU 1 has nothing left when CPU 2 takes over.", [
    { cpu: 0, at: -560, text: "CPU 1", dx: 0, dy: -32, anchor: "start", cls: "cm-old" },
    { cpu: 1, at: 650, text: "CPU 2", dx: -8, dy: -8, anchor: "end", cls: "cm-next" },
  ])}
${panel(over, "The flow needs one and a half CPUs.", `For 0.9 ms CPU 1 is still busy with its queue while CPU 2 works on later packets. The jump in CPU 1’s line is a run of packets that found the queue full and were dropped.`, [
    { cpu: 0, at: -560, text: "CPU 1", dx: 0, dy: -32, anchor: "start", cls: "cm-old" },
    { cpu: 1, at: 520, text: "CPU 2", dx: -8, dy: -8, anchor: "end", cls: "cm-next" },
    { cpu: 0, at: 300, text: `${count(over.late)} overtaken`, dx: 0, dy: 26, anchor: "start", cls: "cm-late" },
  ])}`;
}

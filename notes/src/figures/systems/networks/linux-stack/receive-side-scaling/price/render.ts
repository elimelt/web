// Packets forwarded a second against the work that each one needs, as recorded.
import data from "./data.json" with { type: "json" };
import { RULES, type Line } from "./model.ts";

const W = 370;
const H = 230;
const LEFT = 22;
const BASE = H - 34;
const TOP = 3; // million packets a second
const x = (rules: number): number => LEFT + (rules / 160) * (W - LEFT - 14);
const y = (m: number): number => BASE - (m / TOP) * (BASE - 24);

const NAMES: { line: Line; text: string; at: number; m: number; anchor: "start" | "end" }[] = [
  { line: "spread", text: "64 flows on CPUs 1 to 3", at: 156, m: 2.35, anchor: "end" },
  { line: "alone", text: "all on CPU 0", at: 12, m: 2.5, anchor: "start" },
  { line: "single", text: "one flow on one of them", at: 150, m: 0.28, anchor: "end" },
];

export function render(): string {
  const grid = [0, 1, 2, 3].map((m) => `<line class="cp-grid" x1="${LEFT}" x2="${W}" y1="${y(m)}" y2="${y(m)}"/><text x="${LEFT - 7}" y="${y(m) + 4}" text-anchor="end">${m}</text>`).join("");
  const ticks = [0, 40, 80, 120, 160].map((n) => `<text x="${x(n)}" y="${BASE + 16}" text-anchor="middle">${n}</text>`).join("");
  const lines = NAMES.map(({ line }) => {
    const runs = data.runs[line].flatMap((v, i) => v.map((m) => `<circle class="cp-${line} cp-run" cx="${x(RULES[i]).toFixed(1)}" cy="${y(m).toFixed(1)}" r="2.2"/>`)).join("");
    const points = data[line].map((m, i) => [x(RULES[i]), y(m)]);
    return `${runs}<polyline class="cp-${line}" points="${points.map((p) => p.map((v) => v.toFixed(1)).join(",")).join(" ")}"/>${points.map(([a, b]) => `<circle class="cp-${line}" cx="${a.toFixed(1)}" cy="${b.toFixed(1)}" r="3.5"/>`).join("")}`;
  }).join("");
  const names = NAMES.map((n) => `<text class="cp-${n.line}" x="${x(n.at)}" y="${y(n.m)}" text-anchor="${n.anchor}">${n.text}</text>`).join("");
  const said = NAMES.map((n) => `${n.text}: ${data[n.line].join(", ")}`).join(". ");
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Million packets forwarded a second with ${RULES.join(", ")} firewall rules. ${said}.">
<text x="0" y="12">million packets a second</text>${grid}${ticks}<text x="${W}" y="${H - 3}" text-anchor="end">firewall rules that each packet passes</text>${lines}${names}
</svg>`;
}

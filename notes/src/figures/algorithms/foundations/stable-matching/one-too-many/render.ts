// Recorded by one_too_many.py: 100 companies, 90 to 110 students, 400 runs each.
import data from "./data.json" with { type: "json" };

const [W, H, L, R, T, B] = [342, 236, 26, 8, 30, 34];
const x = (students: number): number => L + 6 + ((students - 90) / 20) * (W - L - R - 12);
const y = (choice: number): number => T + ((choice - 1) / 32) * (H - T - B);

export function render(): string {
  const line = (key: "companies" | "students") => data.map((d) => `${x(d.at).toFixed(1)},${y(d[key]).toFixed(1)}`).join(" ");
  const dots = (key: "companies" | "students") =>
    data.map((d) => `<circle class="mo-${key}" cx="${x(d.at).toFixed(1)}" cy="${y(d[key]).toFixed(1)}" r="${key === "companies" ? 2.6 : 3}"${key === "companies" ? "" : ' fill="white" stroke="currentColor" stroke-width="1.6"'}/>`).join("");
  const ticks = [1, 10, 20, 30].map((v) => `<line class="mo-grid" stroke="#bbb" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text font-size="11.5" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("");
  const under = [90, 95, 100, 105, 110].map((v) => `<text font-size="11.5" x="${x(v)}" y="${H - 18}" text-anchor="middle">${v}</text>`).join("");
  const at = (n: number) => data.find((d) => d.at === n)!;
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="A company's mean choice against the number of students, for 100 companies. With 99 students it is ${at(99).companies} when companies propose and ${at(99).students} when students propose. With 100 it is ${at(100).companies} and ${at(100).students}. With 101 it is ${at(101).companies} and ${at(101).students}.">
<text class="mo-title" font-size="12" x="0" y="12">The choice a company gets, on average (higher is better)</text>
${ticks}${under}
<text class="mo-axis" font-size="11.5" x="${x(100)}" y="${H - 3}" text-anchor="middle">students, for 100 companies</text>
<polyline class="mo-c" fill="none" stroke="currentColor" stroke-width="1.8" points="${line("companies")}"/><polyline class="mo-s" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="5 3" points="${line("students")}"/>
${dots("students")}${dots("companies")}
<text font-size="13" font-weight="600" class="mo-lc" x="${x(98.6)}" y="${y(6.4)}" text-anchor="end">companies propose</text>
<text font-size="13" font-weight="600" class="mo-ls" x="${x(101.2)}" y="${y(15.8)}">students propose</text>
</svg>
<p class="mo-key">Simulated: every list in random order, 400 runs at each size, counting only matched companies. 1 is a company’s first choice.</p>`;
}

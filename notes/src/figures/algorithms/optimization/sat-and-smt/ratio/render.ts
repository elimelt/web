// A still: random 3-SAT at 14 ratios of clauses to variables. The share of
// formulas with a solution above, the median number of conflicts below.
// The numbers are those of random.json, which render.test.ts compares.

export const RATIOS = [2, 2.5, 3, 3.5, 3.75, 4, 4.25, 4.5, 4.75, 5, 5.5, 6, 7, 8];
export const SIZES: { n: number; satisfiable: number[]; conflicts: number[] }[] = [
  {
    n: 50,
    satisfiable: [100, 100, 100, 100, 97, 89, 56, 29, 10, 6, 0, 1, 0, 0],
    conflicts: [0, 1, 2, 7, 14, 23.5, 46.5, 54.5, 51.5, 47, 40.5, 31, 25.5, 21],
  },
  {
    n: 100,
    satisfiable: [100, 100, 100, 100, 100, 91, 55, 20, 7, 0, 0, 0, 0, 0],
    conflicts: [0, 1, 3, 22.5, 55, 142.5, 344.5, 332.5, 307, 251.5, 200, 142, 98, 74],
  },
  {
    n: 150,
    satisfiable: [100, 100, 100, 100, 100, 96, 46, 7, 4, 0, 0, 0, 0, 0],
    conflicts: [0, 1, 5, 34.5, 113.5, 542.5, 2466.5, 1898.5, 1490.5, 1103, 707.5, 491, 291.5, 200.5],
  },
];
export const THRESHOLD = 4.267;

interface Panel {
  top: number;
  height: number;
  max: number;
  ticks: number[];
  title: string;
  of: (s: (typeof SIZES)[number]) => number[];
  say: (v: number) => string;
}
const count = (v: number): string => v.toLocaleString("en-US");
const PANELS: Panel[] = [
  { top: 24, height: 78, max: 100, ticks: [0, 50, 100], title: "Formulas with a solution, %", of: (s) => s.satisfiable, say: (v) => `${v}% have a solution` },
  { top: 136, height: 150, max: 2500, ticks: [0, 500, 1000, 1500, 2000, 2500], title: "Conflicts, median", of: (s) => s.conflicts, say: (v) => `${count(v)} conflicts` },
];

export function chart(name: string, width: number): string {
  const left = 42;
  const right = width - 10;
  const x = (r: number) => left + ((r - 2) / 6) * (right - left);
  const draw = (p: Panel): string => {
    const y = (v: number) => p.top + p.height * (1 - v / p.max);
    const grid = p.ticks.map((t) => `<path class="sr-grid" d="M${left} ${y(t).toFixed(1)}H${right}"/><text class="sr-tick" x="${left - 6}" y="${(y(t) + 4).toFixed(1)}" text-anchor="end">${count(t)}</text>`).join("");
    const lines = SIZES.map((s) => {
      const at = p.of(s).map((v, i) => [x(RATIOS[i]).toFixed(1), y(v).toFixed(1), v] as const);
      const dots = at.map(([a, b, v], i) => `<circle cx="${a}" cy="${b}" r="2.6"><title>${s.n} variables, ratio ${RATIOS[i]}: ${p.say(v)}</title></circle>`).join("");
      return `<g class="sr-line sr-${s.n}"><path d="M${at.map(([a, b]) => `${a} ${b}`).join("L")}"/>${dots}</g>`;
    }).join("");
    return `<text x="${left}" y="${p.top - 10}">${p.title}</text>${grid}<path class="sr-threshold" d="M${x(THRESHOLD).toFixed(1)} ${p.top}V${p.top + p.height}"/>${lines}`;
  };
  const end = PANELS[1].top + PANELS[1].height;
  const under = [2, 3, 4, 5, 6, 7, 8].map((r) => `<text class="sr-tick" x="${x(r).toFixed(1)}" y="${end + 17}" text-anchor="middle">${r}</text>`).join("");
  const label = `Random 3-SAT with 50, 100 and 150 variables. The share of formulas with a solution falls from 100% at a ratio of 3.5 to 0 to 6% at 5. The median number of conflicts is largest near 4.25, where it is 47, 345 and 2,467.`;
  return `<svg class="sr-${name}" viewBox="0 0 ${width} ${end + 38}" role="img" aria-label="${label}">${PANELS.map(draw).join("")}${under}<text class="sr-tick" x="${(left + right) / 2}" y="${end + 34}" text-anchor="middle">clauses per variable</text></svg>`;
}

export const render = (): string => `<p class="sr-key">${SIZES.map((s) => `<span class="sr-${s.n}"><i></i>${s.n} variables</span>`).join("")}<span class="sr-at"><i></i>ratio 4.267</span></p>
${chart("wide", 620)}${chart("narrow", 340)}`;

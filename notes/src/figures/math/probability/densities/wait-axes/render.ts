// A still: one exponential wait with mean 1 s, cut into ten parts of equal chance,
// on a plain axis and on a logarithmic one. A tenth has the same area in both.

const WIDE = 300;
const BASE = 128;
/** Square pixels for probability 1, the same in both drawings. */
const AREA = 6300;

export interface Axis {
  name: string;
  peak: number;
  /** Place of a wait on the axis, in the axis's own length. */
  at: (t: number) => number;
  /** Density per unit of that length. */
  density: (t: number) => number;
  from: number;
  to: number;
  ticks: [number, string][];
  note: string;
}
export const AXES: Axis[] = [
  { name: "Plain axis", peak: 0, at: (t) => t, density: (t) => Math.exp(-t), from: 0, to: 5, ticks: [[0, "0"], [1, "1"], [2, "2"], [3, "3"], [4, "4"], [5, "5 s"]], note: "peak at 0" },
  { name: "Logarithmic axis", peak: 1, at: (t) => Math.log(t), density: (t) => t * Math.exp(-t), from: 0.01, to: 10, ticks: [[0.01, "0.01"], [0.1, "0.1"], [1, "1"], [10, "10 s"]], note: "peak at 1 s" },
];
/** Ends of the ten parts of equal chance. */
export const tenths = Array.from({ length: 11 }, (_, k) => -Math.log(1 - k / 10));

const n = (v: number): string => v.toFixed(1);

function panel(axis: Axis): string {
  const { at, from, to } = axis;
  const scale = WIDE / (at(to) - at(from));
  const x = (t: number) => scale * (at(t) - at(from));
  const y = (t: number) => BASE - (AREA / scale) * axis.density(t);
  const slab = (k: number) => {
    const a = Math.max(from, tenths[k]);
    const b = Math.min(to, tenths[k + 1]);
    const steps = Array.from({ length: 25 }, (_, i) => (from === 0 ? a + ((b - a) * i) / 24 : a * (b / a) ** (i / 24)));
    return `<path class="wa-${k === 0 ? "low" : k === 9 ? "high" : k % 2 ? "odd" : "even"}" d="M${n(x(a))} ${BASE}${steps.map((t) => `L${n(x(t))} ${n(y(t))}`).join("")}V${BASE}Z"/>`;
  };
  const top = n(y(axis.peak) - 7);
  const half = n(x(Math.LN2));
  return `<div><svg viewBox="-8 0 316 164" aria-hidden="true">${tenths.slice(0, 10).map((_, k) => slab(k)).join("")}
<path class="wa-axis" d="M0 ${BASE}H${WIDE}"/><path class="wa-half" d="M${half} ${n(y(Math.LN2))}V${BASE + 5}"/>
<text x="${n(x(axis.peak))}" y="${top}" text-anchor="${axis.peak ? "middle" : "start"}">${axis.note}</text>
${axis.ticks.map(([t, s]) => `<text x="${n(x(t))}" y="${BASE + 17}" text-anchor="${t === from ? "start" : t === to ? "end" : "middle"}">${s}</text>`).join("")}<text x="${WIDE / 2}" y="${BASE + 33}" text-anchor="middle">${axis.name.toLowerCase()}</text></svg></div>`;
}

export function render(): string {
  return `<div class="wa-row" role="img" aria-label="The density of the same random wait on two axes, cut into ten parts that each hold a tenth of the probability. On a plain axis it is highest at 0, on a logarithmic axis at 1 second. The median, 0.69 seconds, divides the ten parts into five and five in both.">${AXES.map(panel).join("")}</div>
<p class="wa-note">An exponential wait with mean 1 s. Each part holds a tenth of the probability, from the <span class="wa-tlow">shortest waits</span> to the <span class="wa-thigh">longest</span>. The upright line is the median, 0.69 s.</p>`;
}

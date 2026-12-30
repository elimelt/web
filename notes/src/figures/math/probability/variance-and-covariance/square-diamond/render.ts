// A still: 400 pairs of independent waits, and the same pairs as sum and difference.

export const N = 400;
/** Runs whose sum passes this are marked in both pictures. */
export const HIGH = 1.6;

export function waits(): [number, number][] {
  let a = 7;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return Array.from({ length: N }, () => [next(), next()]);
}

const fix = (v: number): string => String(Math.round(v * 10) / 10);
const dots = (points: [number, number][], cls: string): string => `<path class="${cls}" d="${points.map(([x, y]) => `M${fix(x)} ${fix(y)}h0`).join("")}"/>`;

export function render(): string {
  const all = waits(), size = 200;
  const split = (put: (p: [number, number]) => [number, number]) => dots(all.filter(([a, b]) => a + b <= HIGH).map(put), "sd-dot") + dots(all.filter(([a, b]) => a + b > HIGH).map(put), "sd-dot sd-high");
  const square = split(([a, b]) => [a * size, (1 - b) * size]);
  const diamond = split(([a, b]) => [((a + b) / 2) * size, ((1 - (a - b)) / 2) * size]);
  const picture = (label: string, inside: string, below: string[], left: string[], name: string, side: string) => `<figure><svg viewBox="-34 -8 242 246" role="img" aria-label="${label}"><path class="sd-edge" d="M0 0V${size}H${size}"/>${inside}<g>${below.map((t, k) => `<text x="${(k * size) / (below.length - 1)}" y="${size + 17}" text-anchor="middle">${t}</text>`).join("")}${left.map((t, k) => `<text x="-7" y="${size - (k * size) / (left.length - 1) + 4}" text-anchor="end">${t}</text>`).join("")}</g><text class="sd-name" x="${size / 2}" y="${size + 34}" text-anchor="middle">${name}</text><text class="sd-name" transform="translate(-22 ${size / 2}) rotate(-90)" text-anchor="middle">${side}</text></svg></figure>`;
  return `<div>${picture("400 dots spread evenly over a square", square, ["0", "1"], ["0", "1"], "first wait A, seconds", "second wait B")}${picture("The same 400 dots, by sum and difference, spread evenly over a square standing on its corner", diamond, ["0", "1", "2"], ["−1", "0", "1"], "A + B", "A − B")}</div><p>The same 400 runs plotted by their two waits, and by the sum and the difference of those waits. The sum and the difference are uncorrelated but dependent.</p>`;
}

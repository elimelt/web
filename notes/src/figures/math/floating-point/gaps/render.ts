// A still: every number from 0 to 4 in a format with 3 exponent and 2 fraction bits.

const BIAS = 3;
/** Positive numbers in order. Exponent field 7 is for infinity and NaN. */
export const NUMBERS: number[] = Array.from({ length: 28 }, (_, code) => {
  const field = code >> 2;
  const fraction = (code & 3) / 4;
  return field ? (1 + fraction) * 2 ** (field - BIAS) : fraction * 2 ** (1 - BIAS);
});

const LEFT = 8;
const UNIT = 81;
const x = (v: number): string => (LEFT + UNIT * v).toFixed(2);
const GROUPS: [number, number, string][] = [[0, 0.25, ""], [0.25, 0.5, "1/16"], [0.5, 1, "1/8"], [1, 2, "1/4"], [2, 4, "1/2"]];

export function render(): string {
  const shown = NUMBERS.filter((v) => v <= 4);
  const ticks = (from: number, to: number) => shown.filter((v) => v >= from && v < to).map((v) => `M${x(v)} 34V58`).join("");
  const groups = GROUPS.slice(1).map(([a, b, gap]) => `<path class="fg-brace" d="M${(Number(x(a)) + 1).toFixed(2)} 27V22H${(Number(x(b)) - 1).toFixed(2)}V27"/><text x="${x((a + b) / 2)}" y="16" text-anchor="middle">${gap}</text>`).join("");
  const labels = [0, 0.5, 1, 2, 3, 4].map((v) => `<text class="fg-at" x="${x(v)}" y="74" text-anchor="middle">${v}</text>`).join("");
  return `<svg viewBox="0 0 340 78" role="img" aria-label="Every number from 0 to 4 in a format with a 3-bit exponent and a 2-bit fraction. The gap is a sixteenth up to 0.5, an eighth up to 1, a quarter up to 2 and a half up to 4."><path class="fg-line" d="M${x(0)} 58H${x(4)}"/><path class="fg-normal" d="${ticks(0.25, 4.1)}"/><path class="fg-low" d="${ticks(0, 0.25)}"/>${groups}${labels}</svg>
<p>Every number from 0 to 4 in a format with 3 exponent bits and 2 fraction bits, with the gap between neighbours above. The <b>orange</b> ones are 0 and the <a href="#special-values">subnormal numbers</a>.</p>`;
}

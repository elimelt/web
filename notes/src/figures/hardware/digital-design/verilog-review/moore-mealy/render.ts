// Draws the half-cycle samples that moore_mealy.sv printed.
export type Waves = Record<string, string>;

export const parse = (text: string): Waves =>
  Object.fromEntries([...text.matchAll(/^(\w+) +([01]+)$/gm)].map((m) => [m[1], m[2]]));

const LEFT = 46, HALF = 17, HIGH = 16, STEP = 32, TOP = 30;
const x = (half: number) => LEFT + half * HALF;

function wave(bits: string, y: number): string {
  const level = (b: string) => (b === "1" ? y - HIGH : y);
  let d = `M${x(0)} ${level(bits[0])}`;
  for (let i = 0; i < bits.length; i++) {
    if (i && bits[i] !== bits[i - 1]) d += `V${level(bits[i])}`;
    d += `H${x(i + 1)}`;
  }
  return d;
}

export function render(waves: Waves): string {
  const names = ["clk", "w", "Moore", "Mealy"];
  const cycles = waves.clk.length / 2;
  const base = (row: number) => TOP + 18 + row * STEP;
  const bottom = base(3) + 4, width = x(cycles * 2) + 6;
  const shade = (from: number, to: number, c: string, words: string) =>
    `<rect class="${c}" x="${x(from)}" y="${base(3) - HIGH - 4}" width="${(to - from) * HALF}" height="${HIGH + 8}"/>` +
    `<text class="${c}" x="${x(from)}" y="${bottom + 16}">${words}</text>`;
  // The first pulse of Mealy, and its lead over Moore on the second.
  const pulse = waves.Mealy.indexOf("1");
  const pulseEnd = waves.Mealy.indexOf("0", pulse);
  const rise = waves.Mealy.indexOf("1", pulseEnd);
  const moore = waves.Moore.indexOf("1");
  const parts = [
    shade(pulse, pulseEnd, "false", "follows w"),
    shade(rise, moore, "early", "one cycle ahead"),
  ];
  for (let n = 0; n < cycles; n++) {
    parts.push(`<path class="edge" d="M${x(2 * n)} ${TOP - 6}V${bottom}"/>`,
      `<text class="n" x="${x(2 * n + 1)}" y="16">${n + 1}</text>`);
  }
  names.forEach((name, row) => parts.push(
    `<text class="name" x="0" y="${base(row) - 3}">${name}</text>`,
    `<path class="wave" d="${wave(waves[name], base(row))}"/>`));
  const alt = "Waves over nine clock cycles. After the single 1 in cycle 2, Mealy is 1 for the first half of cycle 3 and Moore stays 0. " +
    "After the 1s of cycles 5 to 7, Mealy rises at the start of cycle 6 and Moore at the start of cycle 7.";
  return `<svg viewBox="0 0 ${width} ${bottom + 22}" role="img" aria-label="${alt}">${parts.join("")}</svg>`;
}

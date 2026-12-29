// Which instruction bit feeds each bit of the immediate, in each format, as
// RISC-V lays them out and as it would be if branch and jump offsets were the
// S and U fields shifted left by one.
export const FORMATS = ["I", "S", "B", "U", "J"] as const;
export type Format = (typeof FORMATS)[number];
export type Layout = "riscv" | "shifted";
const SIGN = 31;

/** Source of every immediate bit, lowest first; null is a constant 0. */
export function sources(f: Format, layout: Layout): (number | null)[] {
  const s = new Array<number | null>(32).fill(SIGN);
  const put = (imm: number, inst: number, n: number) => {
    for (let i = 0; i < n; i++) s[imm + i] = inst + i;
  };
  if (f === "I") put(0, 20, 11);
  if (f === "S") {
    put(0, 7, 5);
    put(5, 25, 6);
  }
  if (f === "U") {
    s.fill(null, 0, 12);
    put(12, 12, 19);
  }
  if (f === "B" || f === "J") s[0] = null;
  if (f === "B" && layout === "riscv") {
    put(1, 8, 4);
    put(5, 25, 6);
    s[11] = 7;
  }
  if (f === "B" && layout === "shifted") {
    put(1, 7, 5);
    put(6, 25, 6);
  }
  if (f === "J" && layout === "riscv") {
    put(1, 21, 10);
    s[11] = 20;
    put(12, 12, 8);
  }
  if (f === "J" && layout === "shifted") put(1, 12, 19);
  return s;
}

/** The different sources each immediate bit has to choose between, a constant 0 counted as one. */
export const choices = (layout: Layout): (number | null)[][] => {
  const all = FORMATS.map((f) => sources(f, layout));
  return Array.from({ length: 32 }, (_, i) => [...new Set(all.map((s) => s[i]))]);
};

/** Distinct wires from an instruction bit to an immediate bit, the sign bit's own left out. */
export const wires = (layout: Layout): [from: number, to: number][] =>
  choices(layout).flatMap((c, to) => c.filter((x): x is number => x !== null && x !== SIGN).map((from) => [from, to] as [number, number]));

/** Two-way switches it takes to choose: one fewer than the sources, for every bit. */
export const switches = (layout: Layout): number => choices(layout).reduce((n, c) => n + c.length - 1, 0);

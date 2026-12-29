// What five machines issue for the loop of choose.c,
//   c[i] = a[i] < t ? a[i] + b[i] : a[i] - b[i],
// one row per add or subtract and one slot per lane in it. No DOM.
// Checked against results/x86.json (the loops stepped through on a processor)
// and results/lanes.json (an interpreter for the RISC-V loop, and threads
// with a program counter each).

export type Op = "+" | "-";
/** used: the element wanted this. empty: the lane sat through it. off: no element here. */
export type Slot = { state: "used" | "empty" | "off"; i: number };
export interface Row {
  op: Op;
  slots: Slot[];
}
/** The rows one group of elements needs: a vector, a leftover element, or a warp. */
export type Block = Row[];

export interface State {
  n: number;
  /** Elements that take the else. */
  minus: ReadonlySet<number>;
  /** Vector code looks at its mask and jumps over a side that no lane wants. */
  test: boolean;
}

export interface Machine {
  id: string;
  lanes: number;
  /** What happens to elements that don't fill the lanes. */
  tail: "one by one" | "masked";
  /** A branch runs only the sides that some lane wants. */
  branches: boolean;
}

export const MACHINES: Machine[] = [
  { id: "avx2", lanes: 8, tail: "one by one", branches: false },
  { id: "avx512", lanes: 16, tail: "masked", branches: false },
  { id: "rvv128", lanes: 4, tail: "masked", branches: false },
  { id: "rvv512", lanes: 16, tail: "masked", branches: false },
  { id: "warp32", lanes: 32, tail: "masked", branches: true },
];

export const MAX_N = 48;

export function sheet(m: Machine, s: State): Block[] {
  const blocks: Block[] = [];
  for (let first = 0; first < s.n; ) {
    // The scalar remainder ends in a conditional move, so it never branches.
    const scalar = m.tail === "one by one" && s.n - first < m.lanes;
    const lanes = scalar ? 1 : m.lanes;
    const skips = m.branches || (s.test && !scalar);
    const block: Block = [];
    for (const op of ["+", "-"] as const) {
      const slots = Array.from({ length: lanes }, (_, l): Slot => {
        const i = first + l;
        if (i >= s.n) return { state: "off", i: -1 };
        return { state: s.minus.has(i) === (op === "-") ? "used" : "empty", i };
      });
      if (!skips || slots.some((x) => x.state === "used")) block.push({ op, slots });
    }
    blocks.push(block);
    first += lanes;
  }
  return blocks;
}

export function totals(blocks: Block[]): { rows: number; slots: number; used: number } {
  const rows = blocks.flat();
  return {
    rows: rows.length,
    slots: rows.reduce((sum, r) => sum + r.slots.length, 0),
    used: rows.reduce((sum, r) => sum + r.slots.filter((x) => x.state === "used").length, 0),
  };
}

/** "n=40; minus=12,13; test", with minus=odd for every second element. */
export function parse(text: string): State {
  const s = { n: 40, minus: new Set<number>(), test: false };
  for (const part of text.split(";").map((p) => p.trim())) {
    const [key, value = ""] = part.split("=");
    if (key === "n") s.n = Math.max(1, Math.min(MAX_N, Math.round(Number(value)) || 1));
    if (key === "minus")
      s.minus = new Set(value === "odd" ? Array.from({ length: MAX_N / 2 }, (_, k) => 2 * k + 1) : value.split(",").filter(Boolean).map(Number));
    if (key === "test") s.test = true;
  }
  return s;
}

export const DEFAULT = parse("n=40");

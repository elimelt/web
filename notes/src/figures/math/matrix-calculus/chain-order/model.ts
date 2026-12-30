// The cost of multiplying a chain of dense matrices, one joint at a time.
// Multiplying a × b by b × c takes a·b·c multiplications.

export interface Block { name: string; rows: number; cols: number }
export interface Run { order: string; steps: number[]; total: number }
export interface Chain { sizes: number[]; tried: string[]; first: string; last: string }

export const CHAINS: Record<string, Chain> = {
  loss: { sizes: [1, 10, 512, 512, 784], tried: ["((AB)C)D", "A(B(CD))"], first: "loss", last: "input" },
  waist: { sizes: [50, 100, 2, 100, 50], tried: ["((AB)C)D", "A(B(CD))", "(AB)(CD)"], first: "outputs", last: "inputs" },
};

const LETTERS = "ABCDEFGH";
export const blocks = (sizes: number[]): Block[] => sizes.slice(1).map((cols, i) => ({ name: LETTERS[i], rows: sizes[i], cols }));

const wrap = (s: string): string => (s.length > 1 ? `(${s})` : s);
/** The letters alone: the product a block holds, however it was made. */
export const letters = (name: string): string => name.replace(/[()]/g, "");

export function join(row: Block[], i: number): { row: Block[]; cost: number } {
  const [a, b] = [row[i], row[i + 1]];
  const made = { name: wrap(a.name) + wrap(b.name), rows: a.rows, cols: b.cols };
  return { row: [...row.slice(0, i), made, ...row.slice(i + 2)], cost: a.rows * a.cols * b.cols };
}

/** Every way to finish the chain, cheapest first. Two sequences of joins that make the same products are one order. */
export function orders(sizes: number[]): Run[] {
  const found = new Map<string, Run>();
  const go = (row: Block[], steps: number[]) => {
    if (row.length === 1) {
      if (!found.has(row[0].name)) found.set(row[0].name, { order: row[0].name, steps, total: steps.reduce((s, c) => s + c, 0) });
      return;
    }
    for (let i = 0; i + 1 < row.length; i++) {
      const next = join(row, i);
      go(next.row, [...steps, next.cost]);
    }
  };
  go(blocks(sizes), []);
  return [...found.values()].sort((a, b) => a.total - b.total);
}

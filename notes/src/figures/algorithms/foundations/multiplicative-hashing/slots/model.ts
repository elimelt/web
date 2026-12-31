// 1,024 keys, the first multiples of a step, put into a table of 1,024 slots
// by one multiplication modulo 2^64.

export const BITS = 10;
export const SIZE = 1 << BITS;
export const CONSTANTS = { golden: 0x9e3779b97f4a7c15n, sparse: 0x9e37fffffffc0001n } as const;
export const STEPS = [1, 8, 4096, 10946] as const;

export type Constant = keyof typeof CONSTANTS;
export type End = "top" | "low";
export interface State {
  step: number;
  constant: Constant;
  end: End;
}

export function slot(key: bigint, constant: Constant, end: End): number {
  const product = BigInt.asUintN(64, key * CONSTANTS[constant]);
  return Number(end === "top" ? product >> BigInt(64 - BITS) : product & BigInt(SIZE - 1));
}

export interface Table {
  /** Keys in each slot. */
  load: number[];
  used: number;
  fullest: number;
}

export function fill({ step, constant, end }: State): Table {
  const load = new Array<number>(SIZE).fill(0);
  for (let i = 0; i < SIZE; i++) load[slot(BigInt(i * step), constant, end)]++;
  return { load, used: load.filter(Boolean).length, fullest: Math.max(...load) };
}

/** Slots that a random function would use, on average. */
export const RANDOM = SIZE * (1 - (1 - 1 / SIZE) ** SIZE);

// A lookup table with four inputs, as in an iCE40 logic cell: 16 bits, and the
// four inputs spell the number of the bit that comes out.

export type Bit = 0 | 1;
/** Bit n of `init` is the output where the inputs, i3 first, spell n in binary. */
export interface Table {
  init: number;
  /** The inputs as one number, i3 the highest digit. */
  at: number;
}

export const ROWS = 16;
export const bitOf = (init: number, n: number): Bit => ((init >> n) & 1) as Bit;
export const output = (t: Table): Bit => bitOf(t.init, t.at);
export const address = (n: number): string => n.toString(2).padStart(4, "0");
export const hex = (init: number): string => init.toString(16).toUpperCase().padStart(4, "0");

export const flipInput = (t: Table, i: number): Table => ({ ...t, at: t.at ^ (1 << i) });
export const flipBit = (t: Table, n: number): Table => ({ ...t, init: t.init ^ (1 << n) });

/** The inputs that can change the output, for some setting of the others. */
export const used = (init: number): number[] =>
  [0, 1, 2, 3].filter((i) => Array.from({ length: ROWS }, (_, n) => n).some((n) => bitOf(init, n) !== bitOf(init, n ^ (1 << i))));

export const initOf = (f: (i0: Bit, i1: Bit, i2: Bit, i3: Bit) => boolean | number): number =>
  Array.from({ length: ROWS }, (_, n) => n).reduce((sum, n) => sum | ((f(bitOf(n, 0), bitOf(n, 1), bitOf(n, 2), bitOf(n, 3)) ? 1 : 0) << n), 0);

export const TABLES: Record<string, number> = {
  sum: initOf((_, a, b, c) => a ^ b ^ c),
  carry: initOf((_, a, b, c) => a + b + c > 1),
  parity: initOf((i, a, b, c) => i ^ a ^ b ^ c),
  and: initOf((i, a, b, c) => i & a & b & c),
};

/** 1 + 0 + 0 on the adder's sum. */
export const START: Table = { init: TABLES.sum, at: 0b0010 };

/** "carry", or "carry 1100" to set the inputs as well; "C33C" is a table too. */
export function named(state: string, before: Table): Table {
  const [name, at] = state.split(" ");
  const init = TABLES[name] ?? Number.parseInt(name, 16);
  if (!(init >= 0 && init < 1 << ROWS)) throw new Error(`no table ${name}`);
  return { init, at: at ? Number.parseInt(at, 2) : before.at };
}

// The longest path of an 8-bit counter on an iCE40 HX8K, in picoseconds.
export const DELAY = { clock: 540, wire: 588, enter: 259, step: 126, input: 259, setup: 335 };
export const BITS = 8;
export const pathOf = (bits: number): number =>
  DELAY.clock + DELAY.wire + DELAY.enter + (bits - 2) * DELAY.step + DELAY.input + DELAY.setup;

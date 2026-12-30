// Karatsuba on two numbers of 2,048 digits, cut k times: how many digit
// products are left, and how long py_karatsuba.py took. Times are medians of
// five runs, copied from summary.json (the test compares them).

export const DIGITS = 2048;
export const CUTS = 11;
export const MS = [424.6298, 324.1318, 240.1888, 171.6502, 123.2377, 98.88232, 82.17328, 77.43888, 84.64753, 112.3949, 179.8058, 343.439];

/** Digits in a piece after k cuts. */
export const piece = (k: number): number => DIGITS / 2 ** k;
/** Three products where there were four, at every cut. */
export const products = (k: number): number => 3 ** k * piece(k) ** 2;

/** Is the cell in this row and column still multiplied, and at which cut did its row and column part (0 first, k never)? */
export function cell(row: number, col: number, k: number): { kept: boolean; parted: number } {
  let parted = k;
  for (let i = 0; i < k; i++) {
    const down = (row >> (k - 1 - i)) & 1;
    const across = (col >> (k - 1 - i)) & 1;
    if (down && !across) return { kept: false, parted: Math.min(parted, i) };
    if (across && !down) parted = Math.min(parted, i);
  }
  return { kept: true, parted };
}

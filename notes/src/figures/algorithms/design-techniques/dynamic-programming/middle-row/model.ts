// Where the cheapest alignment of two strings crosses the middle row of the
// table, found as Hirschberg does: two passes that keep one row each.

/** Costs of x against every beginning of y: the last row of the table. */
export function lastRow(x: string, y: string): number[] {
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const curr = [i];
    for (let j = 1; j <= y.length; j++) curr.push(Math.min(prev[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1), prev[j] + 1, curr[j - 1] + 1));
    prev = curr;
  }
  return prev;
}

const back = (s: string): string => [...s].reverse().join("");

export function crossing(x: string, y: string): { row: number; column: number; cost: number } {
  const row = x.length >> 1;
  const down = lastRow(x.slice(0, row), y);
  const up = lastRow(back(x.slice(row)), back(y)).reverse();
  const total = down.map((d, j) => d + up[j]);
  const cost = Math.min(...total);
  return { row, column: total.indexOf(cost), cost };
}

/** The cheapest path through (row, column), as corner points of the table. */
export function path(x: string, y: string): [number, number][] {
  if (!x || !y) return [[0, 0], [x.length, y.length]];
  if (x.length === 1) {
    const k = Math.max(y.indexOf(x), 0);
    return [[0, 0], [0, k], [1, k + 1], [1, y.length]];
  }
  const { row, column } = crossing(x, y);
  const lower = path(x.slice(row), y.slice(column)).map(([i, j]): [number, number] => [i + row, j + column]);
  return [...path(x.slice(0, row), y.slice(0, column)), ...lower];
}

/** Made-up strings: y is x with a stretch cut out and another put in. */
export function strings(): [string, string] {
  let s = 11;
  const letters = (n: number) => Array.from({ length: n }, () => "abcdefghijklmnopqrst"[(s = (s * 48271) % 2147483647) % 20]).join("");
  const x = letters(64);
  return [x, x.slice(0, 9) + x.slice(24, 46) + letters(17) + x.slice(46)];
}

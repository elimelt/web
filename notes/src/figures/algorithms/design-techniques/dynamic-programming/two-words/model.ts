// Two words and the table of what it costs to turn beginnings of one into
// beginnings of the other. Also where the cheapest path crosses the middle
// row, found as Hirschberg does: two passes that keep one row each.

export const X = "ocurrance";
export const Y = "occurrence";

/** Every row of the table: row i for the first i letters of x. */
export function table(x: string, y: string): number[][] {
  const rows = [Array.from({ length: y.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= x.length; i++) {
    const above = rows[i - 1];
    const row = [i];
    for (let j = 1; j <= y.length; j++) row.push(Math.min(above[j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1), above[j] + 1, row[j - 1] + 1));
    rows.push(row);
  }
  return rows;
}

/** The cells of a cheapest path, walked back from the last one. On a tie, prefers the pair. */
export function path(x: string, y: string): [number, number][] {
  const t = table(x, y);
  let [i, j] = [x.length, y.length];
  const cells: [number, number][] = [[i, j]];
  while (i || j) {
    if (i && j && t[i][j] === t[i - 1][j - 1] + (x[i - 1] === y[j - 1] ? 0 : 1)) [i, j] = [i - 1, j - 1];
    else if (i && t[i][j] === t[i - 1][j] + 1) i--;
    else j--;
    cells.push([i, j]);
  }
  return cells.reverse();
}

const back = (s: string): string => [...s].reverse().join("");

export interface Meeting {
  /** The row where the passes meet, and the column with the smallest sum. */
  row: number;
  column: number;
  down: number[];
  up: number[];
  sum: number[];
}

export function meeting(x: string, y: string): Meeting {
  const row = x.length >> 1;
  const down = table(x.slice(0, row), y).at(-1)!;
  const up = table(back(x.slice(row)), back(y)).at(-1)!.reverse();
  const sum = down.map((d, j) => d + up[j]);
  return { row, column: sum.indexOf(Math.min(...sum)), down, up, sum };
}

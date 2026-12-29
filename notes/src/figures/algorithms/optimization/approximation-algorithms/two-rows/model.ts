// Two rows of seven, and three blocks of columns that also cover them. Greedy
// takes the blocks, and each new element pays an equal share of its pick.

export interface TwoRows {
  columns: number;
  sets: { name: string; cells: number[] }[];
  picks: { set: number; covers: number; rival: number }[];
  /** What each element pays is 1 / share. */
  share: number[];
}

export function twoRows(m: number): TwoRows {
  const columns = 2 ** m - 1;
  const row = (r: number) => Array.from({ length: columns }, (_, c) => r * columns + c);
  const sets = [
    { name: "top row", cells: row(0) },
    { name: "bottom row", cells: row(1) },
  ];
  // The widest block stands first.
  let from = 0;
  for (let w = 2 ** (m - 1); w >= 1; w /= 2) {
    const cols = Array.from({ length: w }, (_, c) => from + c);
    sets.push({ name: `block of ${2 * w}`, cells: [...cols, ...cols.map((c) => c + columns)] });
    from += w;
  }
  const left = new Set(row(0).concat(row(1)));
  const share: number[] = Array(2 * columns).fill(0);
  const picks: TwoRows["picks"] = [];
  while (left.size) {
    const news = sets.map((s) => s.cells.filter((e) => left.has(e)).length);
    const covers = Math.max(...news);
    const set = news.indexOf(covers);
    picks.push({ set, covers, rival: Math.max(...news.filter((_, i) => i !== set)) });
    for (const e of sets[set].cells) if (left.delete(e)) share[e] = covers;
  }
  return { columns, sets, picks, share };
}

export const pays = (t: TwoRows, cells: number[]): number => cells.reduce((sum, e) => sum + 1 / t.share[e], 0);

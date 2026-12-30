// Three ways to place zeros in half of a matrix, on a corner of a real one:
// 16 recorded outputs (down) and the first 16 inputs (across) of the last
// matrix of T5's encoder layer 8. Weights compete by |w| times the size of their input.

export type Mask = boolean[][]; // [output][input], true = kept

export interface Corner {
  score: number[][]; // [output][input], over all inputs
}

/** Half of each output's inputs, wherever they are. */
export const anyPlace = (c: Corner, share = 0.5): Mask =>
  c.score.map((row) => {
    const gone = new Set([...row.keys()].sort((a, b) => row[a] - row[b]).slice(0, Math.floor(row.length * share)));
    return row.map((_, j) => !gone.has(j));
  });

/** The two best of every four neighbours. */
export const twoOfFour = (c: Corner): Mask =>
  c.score.map((row) =>
    row.map((s, j) => {
      const group = row.slice(j - (j % 4), j - (j % 4) + 4);
      return group.filter((other, k) => other > s || (other === s && k < j % 4)).length < 2;
    }),
  );

/** Whole inputs, by the energy they send to all outputs together. */
export function wholeInputs(c: Corner, share = 0.5): Mask {
  const energy = c.score[0].map((_, j) => c.score.reduce((sum, row) => sum + row[j] ** 2, 0));
  const gone = new Set([...energy.keys()].sort((a, b) => energy[a] - energy[b]).slice(0, Math.floor(energy.length * share)));
  return c.score.map((row) => row.map((_, j) => !gone.has(j)));
}

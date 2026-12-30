// Items go into a bag or stay out, one after the other. What is left to decide
// depends only on the space left, so ways of packing meet at equal weights.

export const W = 58;
export const WEIGHTS = [10, 15, 20, 20, 25, 25];

/** For each number of items decided: space left -> how many ways lead there. */
export function layers(weights: number[]): Map<number, number>[] {
  const all = [new Map([[W, 1]])];
  for (const w of weights) {
    const next = new Map<number, number>();
    const add = (space: number, ways: number) => next.set(space, (next.get(space) ?? 0) + ways);
    for (const [space, ways] of all.at(-1)!) {
      add(space, ways);
      if (w <= space) add(space - w, ways);
    }
    all.push(next);
  }
  return all;
}

export function count(weights: number[]): { ways: number; problems: number } {
  const all = layers(weights);
  return {
    ways: all.reduce((sum, l) => sum + [...l.values()].reduce((a, b) => a + b, 0), 0),
    problems: all.reduce((sum, l) => sum + l.size, 0),
  };
}

/** A weight as typed, or null while it isn't one. */
export function weight(text: string): number | null {
  const n = Number(text);
  return text.trim() && Number.isInteger(n) && n >= 1 && n <= W ? n : null;
}

// Two groups of servers, and the two majorities, one from each, that share as few servers as possible.

export const N = 6;

export interface Pair {
  need: [number, number];
  a: number[];
  b: number[];
  shared: number[];
}

export function closest(first: number[], second: number[]): Pair {
  const need: [number, number] = [Math.floor(first.length / 2) + 1, Math.floor(second.length / 2) + 1];
  const both = first.filter((x) => second.includes(x));
  // Each side takes the servers that only it has, then fills up from opposite ends of what both have.
  const pick = (own: number[], n: number, from: number[]) => [...own, ...from].slice(0, n).sort((x, y) => x - y);
  const a = pick(first.filter((x) => !both.includes(x)), need[0], both.toReversed());
  const b = pick(second.filter((x) => !both.includes(x)), need[1], both);
  return { need, a, b, shared: a.filter((x) => b.includes(x)) };
}

// "Has liked this author before" as a product of two tables. The readers are
// made up; the books are by these authors.

export const AUTHORS = ["King", "Le Guin", "Pratchett", "Rowling"];
export const BOOKS: [title: string, author: number][] = [
  ["It", 0],
  ["Misery", 0],
  ["The Dispossessed", 1],
  ["Tehanu", 1],
  ["Mort", 2],
  ["Small Gods", 2],
  ["Sourcery", 2],
  ["The Ickabog", 3],
];
/** One row per reader: which authors they have liked. */
export const READERS = [
  [1, 0, 0, 1],
  [0, 1, 1, 0],
  [0, 0, 1, 1],
  [1, 0, 0, 0],
  [0, 1, 0, 1],
];

export const bookVector = (author: number): number[] => AUTHORS.map((_, a) => Number(a === author));
export const product = (u: number[], v: number[]): number => u.reduce((s, x, i) => s + x * v[i], 0);

// Nine window problems, the loop that is meant to solve them, and every
// window it could have looked at. No DOM here: the test and the build run it.

export type Item = string | number;

export interface Problem {
  id: string;
  /** Follows "The longest stretch" or "The shortest stretch". */
  ask: string;
  longest: boolean;
  works: boolean;
  numbers: boolean;
  opening: string;
  /** What a cell says about its window. */
  cell: string;
  measure: (w: Item[]) => number;
  passes: (m: number) => boolean;
  /** Why the loop may, or may not, forget a start. */
  why: string;
}

const kinds = (w: Item[]) => new Set(w).size;
const commonest = (w: Item[]) => Math.max(...w.map((x) => w.filter((y) => y === x).length));
const sum = (w: Item[]) => (w as number[]).reduce((a, b) => a + b, 0);

export const PROBLEMS: Problem[] = [
  {
    id: "repeat",
    ask: "with no letter twice",
    longest: true,
    works: true,
    numbers: false,
    opening: "abcbda",
    cell: "repeats",
    measure: (w) => w.length - kinds(w),
    passes: (m) => m === 0,
    why: "A repeat stays in every longer window from the same start.",
  },
  {
    id: "exactly",
    ask: "with exactly two different letters",
    longest: true,
    works: false,
    numbers: false,
    opening: "ab",
    cell: "different letters",
    measure: kinds,
    passes: (m) => m === 2,
    why: "One letter is too few, and the loop takes that for a failure when it only had to wait.",
  },
  {
    id: "spread",
    ask: "whose largest and smallest are at most 2 apart",
    longest: true,
    works: true,
    numbers: true,
    opening: "4, 2, 3, 5, 4, 1",
    cell: "largest − smallest",
    measure: (w) => Math.max(...(w as number[])) - Math.min(...(w as number[])),
    passes: (m) => m <= 2,
    why: "Another number can widen the gap, never close it.",
  },
  {
    id: "average",
    ask: "with an average of at least 2",
    longest: true,
    works: false,
    numbers: true,
    opening: "0, 4",
    cell: "average",
    measure: (w) => sum(w) / w.length,
    passes: (m) => m >= 2,
    why: "A later number can make up for an early one.",
  },
  {
    id: "change",
    ask: "that is all one letter once you change at most one",
    longest: true,
    works: true,
    numbers: false,
    opening: "aabacc",
    cell: "changes needed",
    measure: (w) => w.length - commonest(w),
    passes: (m) => m <= 1,
    why: "Another letter can add a change, never save one.",
  },
  {
    id: "sum",
    ask: "with a sum of at most 2, where numbers may be negative",
    longest: true,
    works: false,
    numbers: true,
    opening: "3, -3",
    cell: "sum",
    measure: sum,
    passes: (m) => m <= 2,
    why: "A later negative number can bring the sum back down.",
  },
  {
    id: "mirror",
    ask: "that reads the same backwards",
    longest: true,
    works: false,
    numbers: false,
    opening: "aba",
    cell: "pairs that differ",
    measure: (w) => w.filter((x, i) => i < w.length - 1 - i && x !== w[w.length - 1 - i]).length,
    passes: (m) => m === 0,
    why: "“ab” fails, and one more letter can complete “aba”.",
  },
  {
    id: "contains",
    ask: "that contains a, b and c",
    longest: false,
    works: true,
    numbers: false,
    opening: "aabbcab",
    cell: "letters missing",
    measure: (w) => ["a", "b", "c"].filter((x) => !w.includes(x)).length,
    passes: (m) => m === 0,
    why: "Whatever a window contains, every window around it contains too.",
  },
  {
    id: "enough",
    ask: "with a sum of at least 7, where numbers may be negative",
    longest: false,
    works: false,
    numbers: true,
    opening: "5, -4, 3, 4",
    cell: "sum",
    measure: sum,
    passes: (m) => m >= 7,
    why: "A negative number in front can hold back a window that would do without it.",
  },
];

export const LIMIT = 9;

/** The text of an input field as elements, or what is wrong with it. */
export function parse(p: Problem, text: string): Item[] | string {
  if (!p.numbers) {
    const letters = [...text.toLowerCase().replace(/[\s,]/g, "")];
    if (letters.some((c) => !/^[a-z]$/.test(c))) return "Letters a to z only.";
    return letters.length > LIMIT ? `At most ${LIMIT} letters.` : letters;
  }
  const words = text.replace(/−/g, "-").split(/[\s,]+/).filter(Boolean);
  if (words.some((w) => !/^-?\d{1,2}$/.test(w))) return "Whole numbers from −99 to 99, with commas between.";
  return words.length > LIMIT ? `At most ${LIMIT} numbers.` : words.map(Number);
}

export interface Run {
  items: Item[];
  /** good[l][r], for l <= r */
  measure: number[][];
  good: boolean[][];
  /** Windows the loop looked at, in order. */
  path: [number, number][];
  found: number | null;
  best: number | null;
  /** A best window, when the loop didn't find one as good. */
  missed: [number, number] | null;
  /** The failing window that cost the loop the missed one: the longest loop drops
   * its start there, the shortest loop waits there and never reaches its start. */
  lost: [number, number] | null;
}

export function run(p: Problem, items: Item[]): Run {
  const n = items.length;
  const measure = items.map((_, l) => items.map((_, r) => (r < l ? NaN : p.measure(items.slice(l, r + 1)))));
  const good = measure.map((row) => row.map((m) => !Number.isNaN(m) && p.passes(m)));
  const better = (a: number, b: number | null) => b === null || (p.longest ? a > b : a < b);

  const path: [number, number][] = [];
  let found: number | null = null;
  let l = 0;
  for (let r = 0; r < n; r++) {
    while (l <= r) {
      path.push([l, r]);
      if (good[l][r] === p.longest) break;
      if (!p.longest && better(r - l + 1, found)) found = r - l + 1;
      l++;
    }
    if (p.longest && l <= r && better(r - l + 1, found)) found = r - l + 1;
  }

  let best: number | null = null;
  let at: [number, number] | null = null;
  for (let a = 0; a < n; a++) {
    for (let b = a; b < n; b++) {
      if (good[a][b] && better(b - a + 1, best)) [best, at] = [b - a + 1, [a, b]];
    }
  }
  const missed = best === found ? null : at;
  const lost = missed && path.filter(([a, b]) => !good[a][b] && (p.longest ? a === missed[0] : b === missed[1])).at(-1);
  return { items, measure, good, path, found, best, missed, lost: lost ?? null };
}

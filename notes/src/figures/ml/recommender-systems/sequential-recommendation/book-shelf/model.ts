// One reader's liked books as a sum of votes. Each book votes for the 100
// books most like it, with the similarity as the vote. Nothing here touches
// the page, so the build, the browser and the tests run the same code.

export interface ShelfFile {
  reader: number;
  /** Liked books, oldest first. */
  books: string[];
  next: string;
  author: string;
  /** The next book's place in `names`. */
  target: number;
  /** How many of the 10,000 books this reader has not rated. */
  unread: number;
  /** Every unread book that some liked book votes for. */
  names: string[];
  /** Base64 of 16-bit words: for each liked book a count, then pairs of name and vote. */
  votes: string;
}

export interface Shelf extends Omit<ShelfFile, "votes"> {
  ballots: { name: Uint16Array; vote: Float64Array }[];
  /** Each liked book's vote for the next one. */
  forNext: number[];
}

const UNIT = 60_000;

export function open(file: ShelfFile): Shelf {
  const bytes = Uint8Array.from(atob(file.votes), (c) => c.charCodeAt(0));
  const words = new Uint16Array(bytes.buffer);
  const ballots: Shelf["ballots"] = [];
  let at = 0;
  for (let b = 0; b < file.books.length; b++) {
    const n = words[at++];
    const name = new Uint16Array(n);
    const vote = new Float64Array(n);
    for (let k = 0; k < n; k++) {
      name[k] = words[at++];
      vote[k] = words[at++] / UNIT;
    }
    ballots.push({ name, vote });
  }
  const forNext = ballots.map((b) => {
    const k = b.name.indexOf(file.target);
    return k < 0 ? 0 : b.vote[k];
  });
  const { votes: _, ...rest } = file;
  return { ...rest, ballots, forNext };
}

export interface Row {
  place: number;
  name: string;
  score: number;
  next: boolean;
}

export interface View {
  /** 1 is the top. null when no book left open votes for the next one. */
  rank: number | null;
  rows: Row[];
}

/** The top `n` unread books, and the next one if it isn't among them. */
export function view(shelf: Shelf, weight: number[], n = 5): View {
  const total = new Float64Array(shelf.names.length);
  shelf.ballots.forEach((b, i) => {
    if (weight[i]) b.name.forEach((j, k) => (total[j] += weight[i] * b.vote[k]));
  });
  const mine = total[shelf.target];
  let above = 0;
  let level = 0;
  for (const t of total) {
    if (t > mine) above++;
    else if (t === mine) level++;
  }
  const rank = mine > 0 ? above + 1 + Math.floor((level - 1) / 2) : null;
  const order = Array.from(total.keys())
    .filter((j) => total[j] > 0)
    .sort((a, b) => total[b] - total[a] || a - b)
    .slice(0, n);
  const rows = order.map((j, k) => ({ place: k + 1, name: shelf.names[j], score: total[j], next: j === shelf.target }));
  if (!rows.some((r) => r.next)) rows.push({ place: rank ?? 0, name: shelf.next, score: mine, next: true });
  return { rank, rows };
}

export const all = (shelf: { books: string[] }): number[] => shelf.books.map(() => 1);
export const last = (shelf: { books: string[] }, n: number): number[] => shelf.books.map((_, i) => (i >= shelf.books.length - n ? 1 : 0));
export const fade = (shelf: { books: string[] }, half: number): number[] => shelf.books.map((_, i) => 0.5 ** ((shelf.books.length - 1 - i) / half));

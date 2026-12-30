// Ranks one reader's books by score + b * log p, where p is a book's share of
// the likes the model was trained on. The scores are recorded from a trained
// model (export_dial.py). Of the 10,000 books the page holds, for each reader,
// every one that can reach the first 50 for some b on the dial.

export interface Reader {
  name: string;
  /** The book the reader liked next: title, training likes, score, and its rank among all books at each b. */
  next: { title: string; likes: number; score: number; rank: number[] };
  /** Training likes and score of every book that can be among the 50. */
  likes: number[];
  score: number[];
  /** Titles, for the books that can be among the first ten. */
  title: Record<string, string>;
  /** Other books of the 10,000, drawn at random, for the background. */
  rest: { likes: number[]; score: number[] };
}

export const PLACES = 50;

export interface Pick {
  /** Positions in reader.likes and reader.score, best first. */
  top: number[];
  /** The total a book needs: the mean of the 50th and the 51st. */
  bar: number;
}

const logLikes = (n: number): number => Math.log(Math.max(n, 1));

/** p is likes / all likes; the constant log(all likes) moves every book alike, so it is left out. */
export const total = (score: number, likes: number, b: number): number => score + b * logLikes(likes);

export function pick(r: Reader, b: number): Pick {
  const sum = r.score.map((s, i) => total(s, r.likes[i], b));
  const order = sum.map((_, i) => i).sort((i, j) => sum[j] - sum[i]);
  return { top: order.slice(0, PLACES), bar: (sum[order[PLACES - 1]] + sum[order[PLACES]]) / 2 };
}

/** The score at which a book with this many likes just makes it. */
export const cut = (bar: number, likes: number, b: number): number => bar - b * logLikes(likes);

// Walks of three steps on a graph of readers and books: from a reader to a
// book they liked, to another reader who liked it, to a book of theirs. A
// step along an edge multiplies by 1/sqrt(degree * degree), as in LightGCN.
// With one-hot vectors and two layers, LightGCN's score for a book not yet
// read is 2/9 of the sum of these walks (reference.json, from NumPy).

export interface Graph {
  readers: string[];
  books: string[];
  /** likes[r][b] */
  likes: boolean[][];
}

export interface Walk {
  /** The liked book it leaves by, and the reader it passes through. */
  via: [number, number];
  steps: [number, number, number];
  weight: number;
}

export interface BookScore {
  book: number;
  liked: boolean;
  walks: Walk[];
  score: number;
}

export const step = (g: Graph, r: number, b: number): number =>
  g.likes[r][b] ? 1 / Math.sqrt(g.likes[r].filter(Boolean).length * g.likes.filter((row) => row[b]).length) : 0;

/** Every book as seen from reader 0. */
export function scores(g: Graph, from = 0): BookScore[] {
  const s = g.likes.map((row, r) => row.map((_, b) => step(g, r, b)));
  return g.books.map((_, book) => {
    const walks: Walk[] = [];
    g.books.forEach((_, i) => {
      if (!s[from][i]) return;
      g.readers.forEach((_, r) => {
        if (!s[r][i] || !s[r][book]) return;
        walks.push({ via: [i, r], steps: [s[from][i], s[r][i], s[r][book]], weight: s[from][i] * s[r][i] * s[r][book] });
      });
    });
    walks.sort((a, b) => b.weight - a.weight);
    return { book, liked: g.likes[from][book], walks, score: walks.reduce((t, w) => t + w.weight, 0) };
  });
}

/** The unread book with the highest score, or null when no walk reaches one. */
export function best(list: BookScore[]): BookScore | null {
  const open = list.filter((s) => !s.liked && s.score > 0);
  return open.length ? open.reduce((a, b) => (b.score > a.score + 1e-12 ? b : a)) : null;
}

export const toggle = (g: Graph, r: number, b: number): Graph => ({ ...g, likes: g.likes.map((row, i) => (i === r ? row.map((x, j) => (j === b ? !x : x)) : row)) });

const BOOKS = ["Emma", "Persuasion", "Dune", "It", "Carrie", "Circe"];
/** Made-up readers. */
const LIKES: Record<string, string> = {
  You: "Emma Dune",
  Mei: "Emma Persuasion",
  Raj: "Dune It Carrie Circe",
  Zoe: "Dune It",
  Lea: "It Carrie",
};

export function example(change: Record<string, string> = {}): Graph {
  const all = { ...LIKES, ...change };
  return { readers: Object.keys(LIKES), books: BOOKS, likes: Object.keys(LIKES).map((r) => BOOKS.map((b) => all[r].split(" ").includes(b))) };
}

/** States the text names. */
export const STATES: Record<string, Graph> = {
  start: example(),
  "mei-reads-more": example({ Mei: "Emma Persuasion It Carrie Circe" }),
};

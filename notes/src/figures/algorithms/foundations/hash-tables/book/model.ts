// The address book: sixteen lines, A to P. A name goes on the line of its
// first letter or on the next blank one, which is linear probing with the
// first letter as the hash function.

export const SIZE = 16;
export type Book = (string | null)[];

/** The order in which the names were written in. */
export const NAMES = "cherry apple avocado banana date blueberry fig grape lemon lime mango".split(" ");

export const letter = (line: number): string => String.fromCharCode(65 + line);
export const home = (name: string): number => name.charCodeAt(0) - 97;
/** Lines between a name's home and the line it is on, past the end and round again if need be. */
export const walked = (name: string, line: number): number => (line - home(name) + SIZE) % SIZE;

export interface Walk {
  /** Lines read, in order. The last one holds the name or ended the search. */
  lines: number[];
  found: boolean;
}

export function search(book: Book, name: string): Walk {
  const lines: number[] = [];
  for (let d = 0; d < SIZE; d++) {
    const i = (home(name) + d) % SIZE;
    lines.push(i);
    if (book[i] === null || book[i] === name) return { lines, found: book[i] === name };
  }
  return { lines, found: false };
}

/** A search in a book kept in order also stops at a name nearer to its home than the search is. */
export function searchInOrder(book: Book, name: string): Walk {
  const lines: number[] = [];
  for (let d = 0; d < SIZE; d++) {
    const i = (home(name) + d) % SIZE;
    lines.push(i);
    const there = book[i];
    if (there === name) return { lines, found: true };
    if (there === null || walked(there, i) < d) return { lines, found: false };
  }
  return { lines, found: false };
}

/** Writes a name on the first blank line its walk meets. Null if the book is full. */
export function put(book: Book, name: string): Book | null {
  for (let d = 0; d < SIZE; d++) {
    const i = (home(name) + d) % SIZE;
    if (book[i] === name) return book;
    if (book[i] === null) return book.with(i, name);
  }
  return null;
}

export const fill = (names: string[]): Book => names.reduce<Book>((b, n) => put(b, n) ?? b, Array(SIZE).fill(null));

/** The same names, each line going to whoever has walked farther. */
export function fillInOrder(names: string[]): Book {
  const book: Book = Array(SIZE).fill(null);
  for (let name of names) {
    let i = home(name);
    for (let d = 0; ; d++, i = (i + 1) % SIZE) {
      const there = book[i];
      if (there === null) break;
      if (walked(there, i) < d) {
        d = walked(there, i);
        book[i] = name;
        name = there;
      }
    }
    book[i] = name;
  }
  return book;
}

/** The lines whose names a search no longer reaches. A second copy of a name counts as such. */
export const lost = (book: Book): number[] => book.flatMap((n, i) => (n !== null && search(book, n).lines.at(-1) !== i ? [i] : []));

export interface Move {
  name: string;
  from: number;
  to: number;
}

/** Erases a line and closes the gap with names whose walk passed over it, until a blank line. */
export function moveUp(book: Book, line: number): { book: Book; moves: Move[]; stayed: number[] } {
  const out = [...book];
  const moves: Move[] = [];
  const stayed: number[] = [];
  let gap = line;
  for (let i = (line + 1) % SIZE; out[i] !== null; i = (i + 1) % SIZE) {
    const name = out[i]!;
    if (walked(name, i) >= (i - gap + SIZE) % SIZE) {
      moves.push({ name, from: i, to: gap });
      out[gap] = name;
      gap = i;
    } else stayed.push(i);
  }
  out[gap] = null;
  return { book: out, moves, stayed };
}

export interface Track {
  from: number;
  to: number;
  lane: number;
}

/** Places vertical lines side by side, the shorter ones nearer. Two may meet on a line where one ends and the other begins. */
export function lanes(spans: { from: number; to: number }[]): Track[] {
  const cells = ({ from, to }: { from: number; to: number }) => Array.from({ length: Math.abs(to - from) }, (_, k) => Math.min(from, to) + k);
  const length = ({ from, to }: { from: number; to: number }) => (to - from + SIZE) % SIZE;
  const taken: Set<number>[] = [];
  return [...spans]
    .sort((a, b) => length(a) - length(b) || a.from - b.from)
    .map(({ from, to }) => {
      // Past the last line the walk goes on at the first.
      const mine = to >= from ? cells({ from, to }) : [...cells({ from, to: SIZE }), ...cells({ from: 0, to })];
      let lane = taken.findIndex((t) => mine.every((c) => !t.has(c)));
      if (lane < 0) lane = taken.push(new Set()) - 1;
      mine.forEach((c) => taken[lane].add(c));
      return { from, to, lane };
    });
}

/** One line per name that isn't at home, from where it belongs to where it is. */
export const tracks = (book: Book): Track[] => lanes(book.flatMap((n, i) => (n !== null && home(n) !== i ? [{ from: home(n), to: i }] : [])));

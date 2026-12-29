// Four sessions of goodbooks-10k, grouped the way a MapReduce job groups them:
// the map function sends keys with values, a hash of the key names a machine,
// and a group sees nothing but the values sent under its key.

export const BOOKS = ["1984", "Animal Farm", "Catcher", "Gatsby", "Lord of the Flies"];
/** The two books the figure asks about. */
export const ASKED: [number, number] = [0, 1];

/** Rows 448563, 524675, 903716 and 1640791 of ratings.csv begin these sessions (idle_sessions.txt). */
export const SESSIONS: boolean[][] = [
  [true, true, false, false, false],
  [true, false, true, true, false],
  [true, true, false, true, true],
  [false, true, false, true, true],
];

/** What map sends. "row" has the key of "book" and another value. */
export const KEYS = ["session", "book", "pair", "row"] as const;
export type Key = (typeof KEYS)[number];
export const MACHINES = 3;

export interface Group {
  key: string;
  /** Books the key names, as indexes; none for a session. */
  names: number[];
  /** What arrived: sessions for a book, lists of books for a session or a row, ones for a pair. */
  values: number[][];
}

const held = (session: boolean[]): number[] => session.flatMap((has, b) => (has ? [b] : []));

/** What the map function sends for one session. */
export function map(kind: Key, session: boolean[], id: number): { key: string; names: number[]; value: number[] }[] {
  const books = held(session);
  if (!books.length) return [];
  if (kind === "session") return [{ key: `session ${id + 1}`, names: [], value: books }];
  if (kind === "book") return books.map((b) => ({ key: BOOKS[b], names: [b], value: [id] }));
  if (kind === "row") return books.length < 2 ? [] : books.map((b) => ({ key: BOOKS[b], names: [b], value: books.filter((o) => o !== b) }));
  return books.flatMap((a, i) => books.slice(i + 1).map((b) => ({ key: `${BOOKS[a]} + ${BOOKS[b]}`, names: [a, b], value: [1] })));
}

/** The machine a key goes to: Java's String.hashCode without its sign, modulo the machines. */
export function machineOf(key: string): number {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (Math.imul(h, 31) + key.charCodeAt(i)) | 0;
  return (h & 0x7fffffff) % MACHINES;
}

export interface Shuffled {
  records: number;
  machines: Group[][];
}

export function shuffle(kind: Key, sessions: boolean[][]): Shuffled {
  const groups = new Map<string, Group>();
  let records = 0;
  sessions.forEach((session, id) => {
    for (const { key, names, value } of map(kind, session, id)) {
      records++;
      if (!groups.has(key)) groups.set(key, { key, names, values: [] });
      groups.get(key)!.values.push(value);
    }
  });
  const machines: Group[][] = Array.from({ length: MACHINES }, () => []);
  for (const g of groups.values()) machines[machineOf(g.key)].push(g);
  return { records, machines };
}

/**
 * How often the two asked books share a session, read off one group's values.
 * Null when no group could know: under "session" each group sees one session,
 * and under "book" a group sees which sessions held its own book only.
 */
export function answer(kind: Key, s: Shuffled): number | null {
  const [a, b] = ASKED;
  const all = s.machines.flat();
  if (kind === "pair") return all.find((g) => g.names.includes(a) && g.names.includes(b))?.values.length ?? 0;
  if (kind === "row") return all.find((g) => g.names[0] === a)?.values.filter((v) => v.includes(b)).length ?? 0;
  return null;
}

// Companies and students, 0 to n - 1 on each side. A list is favourite first,
// and a pairing m gives company c the student m[c].

export interface Market {
  companies: number[][];
  students: number[][];
}
export type Pair = [company: number, student: number];

const lists = (rows: string): number[][] => rows.split(" ").map((r) => [...r].map((d) => Number(d) - 1));
const market = (companies: string, students: string): Market => ({ companies: lists(companies), students: lists(students) });

/** Tamura's lists: from 16 of the 24 pairings no order of moves ever ends. */
export const LOOP = market("1324 2431 3142 4213", "2413 3124 4231 1342");
/** Nine asks, five refusals, three stable matchings. */
export const NINE = market("1243 2314 1342 2314", "4312 3124 1342 4231");
/** S1 does better with a false list. */
export const LIE = market("123 123 213", "312 132 123");

/** The company that student s has in m. */
export const companyOf = (m: number[], s: number): number => m.indexOf(s);

/** The blocking pairs: they prefer each other to the partners they have. */
export function unhappy({ companies, students }: Market, m: number[]): Pair[] {
  const out: Pair[] = [];
  companies.forEach((list, c) => {
    for (const s of list.slice(0, list.indexOf(m[c]))) {
      if (students[s].indexOf(c) < students[s].indexOf(companyOf(m, s))) out.push([c, s]);
    }
  });
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** c and s go off together, and the two they leave behind pair up. */
export function settle(m: number[], [c, s]: Pair): number[] {
  const next = [...m];
  next[companyOf(m, s)] = m[c];
  next[c] = s;
  return next;
}

export function permutations(n: number): number[][] {
  if (!n) return [[]];
  return permutations(n - 1).flatMap((p) => Array.from({ length: n }, (_, i) => [...p.slice(0, i), n - 1, ...p.slice(i)]));
}

/** Every stable matching, best for the companies first. */
export function stable(k: Market): number[][] {
  const cost = (m: number[]) => m.reduce((t, s, c) => t + k.companies[c].indexOf(s), 0);
  return permutations(k.companies.length)
    .filter((m) => !unhappy(k, m).length)
    .sort((a, b) => cost(a) - cost(b));
}

/** Companies ask, students hold. */
export interface Run {
  /** The company each student holds, or null. */
  holds: (number | null)[];
  /** How many names on its list each company has asked. */
  asked: number[];
  refused: Pair[];
  asks: number;
  /** What the last ask did. */
  last: { company: number; student: number; other: number | null; loser: number | null } | null;
}

export const begin = (k: Market): Run => ({ holds: k.students.map(() => null), asked: k.companies.map(() => 0), refused: [], asks: 0, last: null });

export const waiting = (r: Run): number[] => r.asked.map((_, c) => c).filter((c) => !r.holds.includes(c));

export const nextAsk = (k: Market, r: Run, c: number): number => k.companies[c][r.asked[c]];

export function ask(k: Market, r: Run, c: number): Run {
  const s = nextAsk(k, r, c);
  const other = r.holds[s];
  const list = k.students[s];
  const keeps = other === null || list.indexOf(c) < list.indexOf(other) ? c : other;
  const loser = other === null ? null : keeps === c ? other : c;
  return {
    holds: r.holds.map((h, i) => (i === s ? keeps : h)),
    asked: r.asked.map((a, i) => (i === c ? a + 1 : a)),
    refused: loser === null ? r.refused : [...r.refused, [loser, s]],
    asks: r.asks + 1,
    last: { company: c, student: s, other, loser },
  };
}

/** Runs to the end, the first waiting company asking next unless pick says otherwise. */
export function finish(k: Market, r = begin(k), pick = (w: number[]) => w[0]): Run {
  while (waiting(r).length) r = ask(k, r, pick(waiting(r)));
  return r;
}

export const matching = (r: Run): number[] => r.asked.map((_, c) => r.holds.indexOf(c));

/** The same people with the two sides swapped, so that students ask. */
export const swap = (k: Market): Market => ({ companies: k.students, students: k.companies });

/** What student s ends up with when it hands in this list instead of its own. */
export function handIn(k: Market, s: number, list: number[]): Run {
  return finish({ companies: k.companies, students: k.students.map((own, i) => (i === s ? list : own)) });
}

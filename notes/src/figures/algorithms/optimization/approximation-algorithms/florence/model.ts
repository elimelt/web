// Fifteen families, twenty marriages, a cover and a proof. The families picked
// are a cover when no marriage is missed. The marriages claimed fall into
// groups that share no family, and each group needs its own picks: that sum is
// a floor under every cover.

export const MARRIAGES: readonly (readonly [string, string])[] = [
  ["Acciaiuoli", "Medici"],
  ["Albizzi", "Ginori"],
  ["Albizzi", "Guadagni"],
  ["Albizzi", "Medici"],
  ["Barbadori", "Castellani"],
  ["Barbadori", "Medici"],
  ["Bischeri", "Guadagni"],
  ["Bischeri", "Peruzzi"],
  ["Bischeri", "Strozzi"],
  ["Castellani", "Peruzzi"],
  ["Castellani", "Strozzi"],
  ["Guadagni", "Lamberteschi"],
  ["Guadagni", "Tornabuoni"],
  ["Medici", "Ridolfi"],
  ["Medici", "Salviati"],
  ["Medici", "Tornabuoni"],
  ["Pazzi", "Salviati"],
  ["Peruzzi", "Strozzi"],
  ["Ridolfi", "Strozzi"],
  ["Ridolfi", "Tornabuoni"],
];
export const FAMILIES: readonly string[] = [...new Set(MARRIAGES.flat())].sort();
/** A group is small enough to check by eye. */
export const LARGEST = 3;

export interface State {
  picked: string[];
  /** Indexes into MARRIAGES, oldest first. */
  claims: number[];
}
export interface Group {
  families: string[];
  claims: number[];
  /** The fewest picks that settle its claimed marriages. */
  needs: number;
}

export const marriage = (a: string, b: string): number => {
  const i = MARRIAGES.findIndex((m) => m.includes(a) && m.includes(b));
  if (i < 0) throw new Error(`${a} and ${b} are not tied`);
  return i;
};

export const missed = (picked: string[]): number[] => MARRIAGES.flatMap((m, i) => (m.some((f) => picked.includes(f)) ? [] : [i]));

export function groups(claims: number[]): Group[] {
  const out: Group[] = [];
  for (const c of claims) {
    const touching = out.filter((g) => MARRIAGES[c].some((f) => g.families.includes(f)));
    const joined = {
      families: [...new Set([...touching.flatMap((g) => g.families), ...MARRIAGES[c]])],
      claims: [...touching.flatMap((g) => g.claims), c],
      needs: 1,
    };
    // Two families, or three of which one is in both marriages, need one pick.
    // Three families all tied to one another need two.
    if (joined.claims.length === 3) joined.needs = 2;
    for (const g of touching) out.splice(out.indexOf(g), 1);
    out.push(joined);
  }
  return out;
}

export const floor = (claims: number[]): number => groups(claims).reduce((sum, g) => sum + g.needs, 0);

/** Claims a marriage or gives it up. Claims it would tie into too large a group make way. */
export function toggleClaim(claims: number[], c: number): number[] {
  if (claims.includes(c)) return claims.filter((x) => x !== c);
  const next = [...claims, c];
  if (groups(next).every((g) => g.families.length <= LARGEST)) return next;
  return [...claims.filter((x) => !MARRIAGES[x].some((f) => MARRIAGES[c].includes(f))), c];
}

export const togglePick = (picked: string[], f: string): string[] => (picked.includes(f) ? picked.filter((x) => x !== f) : [...picked, f]);

/** Taking both ends: act on each marriage with neither family picked. */
export function bothEnds(order: number[]): State {
  const s: State = { picked: [], claims: [] };
  for (const i of order) {
    if (MARRIAGES[i].some((f) => s.picked.includes(f))) continue;
    s.claims.push(i);
    s.picked.push(...MARRIAGES[i]);
  }
  return s;
}

/** Whether two states show the same, in whatever order they came about. */
export const same = (a: State, b: State): boolean =>
  [...a.picked].sort().join() === [...b.picked].sort().join() && [...a.claims].sort().join() === [...b.claims].sort().join();

const run = (...pairs: [string, string][]): State => bothEnds(pairs.map(([a, b]) => marriage(a, b)));

export const STATES: Record<string, State> = {
  opening: run(["Peruzzi", "Strozzi"], ["Barbadori", "Medici"], ["Albizzi", "Ginori"], ["Guadagni", "Lamberteschi"], ["Pazzi", "Salviati"], ["Ridolfi", "Tornabuoni"]),
  four: run(["Albizzi", "Guadagni"], ["Castellani", "Peruzzi"], ["Medici", "Salviati"], ["Ridolfi", "Strozzi"]),
  seven: run(["Acciaiuoli", "Medici"], ["Albizzi", "Ginori"], ["Barbadori", "Castellani"], ["Bischeri", "Peruzzi"], ["Guadagni", "Lamberteschi"], ["Pazzi", "Salviati"], ["Ridolfi", "Strozzi"]),
  met: {
    picked: ["Albizzi", "Barbadori", "Guadagni", "Medici", "Peruzzi", "Salviati", "Strozzi", "Tornabuoni"],
    claims: [
      marriage("Bischeri", "Peruzzi"),
      marriage("Bischeri", "Strozzi"),
      marriage("Peruzzi", "Strozzi"),
      marriage("Acciaiuoli", "Medici"),
      marriage("Albizzi", "Ginori"),
      marriage("Barbadori", "Castellani"),
      marriage("Guadagni", "Lamberteschi"),
      marriage("Pazzi", "Salviati"),
      marriage("Ridolfi", "Tornabuoni"),
    ],
  },
  empty: { picked: [], claims: [] },
};

const NUMBERS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen"];
export const word = (n: number): string => NUMBERS[n] ?? String(n);
const Word = (n: number): string => word(n)[0].toUpperCase() + word(n).slice(1);
const list = (names: string[]): string => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/** One sentence on what stands now; `last` is the marriage claimed a moment ago and `gave` how many made way for it. */
export function sentence(s: State, last = -1, gave = 0): string {
  const out = missed(s.picked);
  const low = floor(s.claims);
  if (!out.length && low === s.picked.length) return `The bound equals the size of the cover, so these ${word(low)} families are a minimum cover.`;
  const g = groups(s.claims).find((x) => x.claims.includes(last));
  if (gave) return `${MARRIAGES[last].join("–")} replaced ${word(gave)} marriage${gave === 1 ? " that shares" : "s that share"} a family with it. A piece holds at most three families.`;
  if (g?.claims.length === 2) {
    const [a, b] = g.claims.map((c) => MARRIAGES[c]);
    const shared = a.find((f) => b.includes(f));
    const ends = [...a, ...b].filter((f) => f !== shared);
    const third = MARRIAGES.find((m) => ends.every((f) => m.includes(f)));
    return `${shared} is in both marriages, so one pick can cover both. ${third ? `With ${third.join("–")} as well, these three families need two.` : "The second doesn’t raise the bound."}`;
  }
  if (g?.claims.length === 3) return `${list([...g.families].sort())} are all married to one another. One pick leaves a marriage uncovered, so they need two.`;
  if (out.length) return out.length <= 3 ? `Not covered: ${list(out.map((i) => MARRIAGES[i].join("–")))}.` : `${out.length === MARRIAGES.length ? "All twenty" : Word(out.length)} marriages have neither family picked.`;
  if (!low) return "Every marriage is covered. No marriage is selected for the lower bound.";
  const between = `A minimum cover has ${low + 1 === s.picked.length ? `${word(low)} or ${word(low + 1)}` : `between ${word(low)} and ${word(s.picked.length)}`} families.`;
  // Seven pairs use fourteen of the fifteen families.
  const pairsOnly = groups(s.claims).every((x) => x.families.length === 2);
  return pairsOnly && low === Math.floor(FAMILIES.length / 2) ? `${between} A matching can’t prove more, since fifteen families form at most seven pairs.` : between;
}

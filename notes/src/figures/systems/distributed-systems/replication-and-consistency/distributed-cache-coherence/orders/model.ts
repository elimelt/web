// Small programs around a look-aside cache, run one step at a time in the
// order the reader picks. A page fetches a price through the cache; a shop
// changes it. A step is one operation on something shared, and each has a
// letter, so an order is a string such as "GRWDS".
//
//   G  the page asks the cache        W  the shop writes the database
//   R  the page reads the database    D  the cached price is deleted
//   S  the page fills the cache       C  the replica copies the database
//
// orders.py in the note's experiments folder runs the same programs as real
// Python and lists every order; the tests compare the two.

export type Step = "G" | "R" | "S" | "W" | "D" | "C";
export type Actor = "page" | "shop" | "copy";
export type Program = "plain" | "first" | "token" | "replica" | "log";

export const OLD = 40;
export const NEW = 35;

export const PROGRAMS: Record<Program, Partial<Record<Actor, Step[]>>> = {
  plain: { page: ["G", "R", "S"], shop: ["W", "D"] },
  first: { page: ["G", "R", "S"], shop: ["D", "W"] },
  token: { page: ["G", "R", "S"], shop: ["W", "D"] },
  replica: { page: ["G", "R", "S"], shop: ["W", "D"], copy: ["C"] },
  log: { page: ["G", "R", "S"], shop: ["W"], copy: ["C", "D"] },
};
export const usesTokens = (p: Program): boolean => p !== "plain" && p !== "first";
export const hasReplica = (p: Program): boolean => p === "replica" || p === "log";

export interface State {
  db: number;
  replica: number | null; // null: there is none
  cache: number | null;
  token: number | null; // the token the cache would still accept
  held: number | null; // the token the page carries
  price: number | null; // the page's own variable
  refused: boolean;
}

export const start = (p: Program): State => ({ db: OLD, replica: hasReplica(p) ? OLD : null, cache: null, token: null, held: null, price: null, refused: false });

export const actorOf = (p: Program, step: Step): Actor => (Object.keys(PROGRAMS[p]) as Actor[]).find((a) => PROGRAMS[p][a]!.includes(step))!;

/** The steps that can run next. There is nothing to copy before the write. */
export function ready(p: Program, order: string): Step[] {
  const out: Step[] = [];
  for (const steps of Object.values(PROGRAMS[p])) {
    const next = steps.find((x) => !order.includes(x));
    if (!next || (next === "C" && !order.includes("W"))) continue;
    out.push(next);
  }
  return out;
}

export function apply(p: Program, s: State, step: Step): State {
  switch (step) {
    case "G":
      // With one page nothing can have filled the cache yet, so this is always a miss.
      return usesTokens(p) ? { ...s, token: 1, held: 1 } : s;
    case "R":
      return { ...s, price: s.replica ?? s.db };
    case "S":
      if (usesTokens(p) && s.token !== s.held) return { ...s, held: null, refused: true };
      return { ...s, cache: s.price, token: null, held: null };
    case "W":
      return { ...s, db: NEW };
    case "D":
      return { ...s, cache: null, token: null };
    case "C":
      return { ...s, replica: s.db };
  }
}

export const play = (p: Program, order: string): State => [...order].reduce((s, x) => apply(p, s, x as Step), start(p));

export const finished = (p: Program, order: string): boolean => ready(p, order).length === 0;
/** Wrong for good: every program is done and the cache still has the old price. */
export const isWrong = (p: Program, order: string): boolean => finished(p, order) && play(p, order).cache === OLD;

/** Every complete order, the ones that start alike side by side. */
export function allOrders(p: Program, order = ""): string[] {
  const next = ready(p, order);
  return next.length ? next.flatMap((x) => allOrders(p, order + x)) : [order];
}

/** Keeps the longest runnable beginning of a string from outside. */
export function clean(p: Program, order: string): string {
  let out = "";
  for (const x of order) {
    if (!ready(p, out).includes(x as Step)) break;
    out += x;
  }
  return out;
}

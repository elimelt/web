// A small CDCL solver whose decisions are made by the reader. The formula
// says that two circuits for the carry out of an adder column differ. It is
// the one in measure.py, and model.test.ts compares the two runs.

export const NAMES = ["a", "b", "c", "g", "p", "t", "u", "x", "y", "v"] as const;
export const INPUTS = ["a", "b", "c"] as const;

const CLAUSES = `~g a, ~g b, g ~a ~b, ~p a b, ~p ~a ~b, p ~a b, p a ~b, ~t p, ~t c, t ~p ~c,
u ~g, u ~t, ~u g t, ~x b, ~x c, x ~b ~c, ~y a, ~y c, y ~a ~c, v ~g, v ~x, v ~y, ~v g x y,
u v, ~u ~v`;

/** A literal is a variable's number from 1, negative if the variable is negated. */
export const lit = (word: string): number => {
  const no = word.startsWith("~");
  const i = NAMES.indexOf(word.replace("~", "") as (typeof NAMES)[number]) + 1;
  if (!i) throw new Error(`no variable ${word}`);
  return no ? -i : i;
};
export const FORMULA: readonly (readonly number[])[] = CLAUSES.split(",").map((c) => c.trim().split(/\s+/).map(lit));

export interface Step {
  lit: number;
  level: number;
  /** The clause that forced it, or null for a decision. */
  why: readonly number[] | null;
}
export interface Conflict {
  violated: readonly number[];
  /** The clauses resolved with, newest assignment first, and what each step leaves. */
  steps: { why: readonly number[]; left: readonly number[] }[];
  learned: readonly number[];
  back: number;
}
export interface State {
  trail: Step[];
  level: number;
  learned: (readonly number[])[];
  conflict: Conflict | null;
  /** A clause is violated and nothing was decided: the formula has no solution. */
  closed: boolean;
}

export const holds = (trail: readonly Step[], l: number): boolean | null => {
  const s = trail.find((x) => Math.abs(x.lit) === Math.abs(l));
  return s ? s.lit === l : null;
};
const tidy = (c: Iterable<number>): number[] => [...new Set(c)].sort((a, b) => Math.abs(a) - Math.abs(b));

function analyse(trail: readonly Step[], level: number, violated: readonly number[]): Conflict {
  const at = (l: number) => trail.find((x) => x.lit === -l)!.level;
  let clause = tidy(violated);
  const steps: Conflict["steps"] = [];
  for (const s of [...trail].reverse()) {
    if (clause.filter((l) => at(l) === level).length <= 1) break;
    if (!clause.includes(-s.lit) || !s.why) continue;
    clause = tidy([...clause, ...s.why].filter((l) => Math.abs(l) !== Math.abs(s.lit)));
    steps.push({ why: s.why, left: clause });
  }
  const learned = clause.filter((l) => at(l) > 0);
  return { violated, steps, learned, back: Math.max(0, ...learned.map(at).filter((x) => x < level)) };
}

/** Unit propagation, in the order in which the literals became true. */
function propagate(s: State, from: number): State {
  const trail = [...s.trail];
  const clauses = [...FORMULA, ...s.learned];
  const stop = (violated: readonly number[]): State =>
    s.level ? { ...s, trail, conflict: analyse(trail, s.level, violated) } : { ...s, trail, closed: true };
  for (let i = from; i < trail.length; i++) {
    for (const c of clauses) {
      if (!c.includes(-trail[i].lit) || c.some((l) => holds(trail, l))) continue;
      const free = c.filter((l) => holds(trail, l) === null);
      if (!free.length) return stop(c);
      if (free.length === 1) trail.push({ lit: free[0], level: s.level, why: c });
    }
  }
  return { ...s, trail };
}

export const start = (): State => ({ trail: [], level: 0, learned: [], conflict: null, closed: false });

export function decide(s: State, l: number): State {
  if (s.conflict || s.closed || holds(s.trail, l) !== null) return s;
  const level = s.level + 1;
  return propagate({ ...s, level, trail: [...s.trail, { lit: l, level, why: null }] }, s.trail.length);
}

/** Adds the learned clause, undoes the levels above `back` and lets the clause act there. */
export function learn(s: State): State {
  if (!s.conflict) return s;
  const { learned, back } = s.conflict;
  const trail = s.trail.filter((x) => x.level <= back);
  const forced = learned.find((l) => holds(trail, l) === null)!;
  const next = { trail: [...trail, { lit: forced, level: back, why: learned }], level: back, learned: [...s.learned, learned], conflict: null, closed: false };
  return propagate(next, trail.length);
}

const play = (moves: string): State => moves.split(" ").reduce((s, m) => (m === "learn" ? learn(s) : decide(s, lit(m))), start());

export const STATES: Record<string, State> = {
  empty: start(),
  first: play("~c a b"),
  second: play("~c a b learn ~c"),
  third: play("~c a b learn ~c learn a"),
  end: play("~c a b learn ~c learn a learn b learn"),
  other: play("a c"),
};

// Three recorded runs of one shared value, and what it takes to explain them:
// give every operation one instant, let the last write before a read decide
// what the read should have seen, and compare that with what it did see.
//
// The rule says where an instant may go.
//   clock  inside the operation's own interval
//   own    anywhere, as long as each client's operations keep their order
//   each   as own, but every client gets a timeline of its own, with its
//          operations and everyone's writes, and a write stays before the
//          reads that saw it

import data from "./runs.json" with { type: "json" };

export type Place = "café" | "park" | "pier";
export type Rule = "clock" | "own" | "each";
export type RunName = keyof typeof data;

export interface Op {
  id: number;
  who: string;
  kind: "set" | "saw";
  place: Place;
  start: number;
  end: number;
}

export interface Board {
  /** Whose timeline this is, or null for one that all share. */
  whose: string | null;
  ops: Op[];
  /** The instant of each operation, by id. */
  at: Record<number, number>;
}

/** Milliseconds across every figure, so that the runs can be compared. */
export const SPAN = 55;
export const START: Place = "café";
/** The least distance between two instants whose order matters, so that knobs stay apart. */
export const GAP = 2;

export const run = (name: RunName): Op[] =>
  data[name].ops.map((o, id) => ({ id, who: o.who, kind: o.kind as Op["kind"], place: o.place as Place, start: o.start, end: o.end }));

export const recorded = (name: RunName) => data[name];

export const clients = (ops: Op[]): string[] => [...new Set(ops.map((o) => o.who))];

/** Where writes start when their middles would lie too close together to read. */
const OPENS: Partial<Record<RunName, Record<number, number>>> = {
  checked: { 0: 20, 3: 29 },
  // In the order of etcd's log, which leaves only Ana's read to move.
  local: { 0: 14, 2: 28 },
};

export function boards(name: RunName, rule: Rule): Board[] {
  const ops = run(name);
  const middle = (list: Op[]) => Object.fromEntries(list.map((o) => [o.id, (o.start + o.end) / 2]));
  if (rule !== "each") return [{ whose: null, ops, at: { ...middle(ops), ...OPENS[name] } }];
  return clients(ops).map((whose) => {
    const seen = ops.filter((o) => o.who === whose || o.kind === "set");
    return { whose, ops: seen, at: middle(seen) };
  });
}

/** Pairs [a, b] in which a has to come before b. */
export function links(ops: Op[], rule: Rule): [number, number][] {
  if (rule === "clock") return [];
  const out: [number, number][] = [];
  for (const a of ops)
    for (const b of ops) {
      const own = a.who === b.who && a.end < b.start;
      const cause = rule === "each" && a.kind === "set" && b.kind === "saw" && a.place === b.place;
      if (own || cause) out.push([a.id, b.id]);
    }
  return out;
}

/** Where an operation's instant may go while the others stay put. */
export function range(board: Board, op: Op, rule: Rule): [number, number] {
  if (rule === "clock") return [op.start, op.end];
  let lo = 0;
  let hi = SPAN;
  for (const [a, b] of links(board.ops, rule)) {
    if (b === op.id) lo = Math.max(lo, board.at[a] + GAP);
    if (a === op.id) hi = Math.min(hi, board.at[b] - GAP);
  }
  return [lo, Math.max(lo, hi)];
}

export function place(board: Board, id: number, t: number, rule: Rule): Board {
  const op = board.ops.find((o) => o.id === id)!;
  const [lo, hi] = range(board, op, rule);
  return { ...board, at: { ...board.at, [id]: Math.min(hi, Math.max(lo, t)) } };
}

/** The operations in the order their instants give. */
export const order = (b: Board): Op[] => [...b.ops].sort((x, y) => b.at[x.id] - b.at[y.id] || x.id - y.id);

export interface Story {
  /** What the shared value was, from instant to instant. */
  spells: { place: Place; from: number; to: number }[];
  /** For each read, what the value was at its instant. */
  was: Record<number, Place>;
  wrong: Op[];
}

export function story(b: Board): Story {
  const spells: Story["spells"] = [{ place: START, from: 0, to: SPAN }];
  const was: Story["was"] = {};
  const wrong: Op[] = [];
  for (const op of order(b)) {
    const now = spells[spells.length - 1];
    if (op.kind === "set") {
      now.to = b.at[op.id];
      spells.push({ place: op.place, from: b.at[op.id], to: SPAN });
    } else {
      was[op.id] = now.place;
      if (now.place !== op.place) wrong.push(op);
    }
  }
  return { spells, was, wrong };
}

/** Correct arrangements, where one exists: run and rule, then instants by board. */
const SHOWN: Partial<Record<string, Record<number, number>[]>> = {
  // Cleo's write between Ben's first read and Ana's write, as etcd ordered them.
  "checked clock": [{ 0: 27, 1: 8, 2: 36.77, 3: 17 }],
  // Ana's read moved back to before Ben's write.
  "local own": [{ 0: 14, 1: 21, 2: 28, 3: 53.13, 4: 36.67 }],
  "anywhere each": [
    { 0: 21.98, 1: 48.39, 2: 30.94 },
    { 0: 36, 2: 27, 3: 44.03 },
  ],
};

export function solved(name: RunName, rule: Rule): Board[] | null {
  const shown = SHOWN[`${name} ${rule}`];
  return shown ? boards(name, rule).map((b, i) => ({ ...b, at: shown[i] })) : null;
}

/** What a figure opens with: a correct arrangement, or else one that leaves a single wrong read. */
export const opening = (name: RunName, rule: Rule): Board[] => solved(name, rule) ?? boards(name, rule);

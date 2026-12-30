// Recorded runs of two three-statement transactions in all 20 orders on real
// servers (isolation-experiments/orders.py), and what follows from what each
// transaction read: who has to come before whom, and whether that is possible.

import data from "./data.json" with { type: "json" };

export type Who = "A" | "B";
export type Kind = "oncall" | "counter" | "transfer" | "booking";
export type Verdict = "right" | "waited" | "failed" | "wrong";

export interface Step {
  who: Who;
  /** Which of the transaction's three statements. */
  n: number;
  /** What a SELECT returned. */
  rows?: string[];
  /** "write" when it changed something, "none" when the program had nothing to do, "gone" after a failure. */
  did: "read" | "write" | "none" | "commit" | "gone";
  waited: boolean;
  /** Place of the step that let a waiting statement go on. */
  until?: number;
  error?: string;
}

export interface Run {
  order: string;
  steps: Step[];
  final: [string, number][];
}

export interface Edge {
  first: Who;
  /** The one whose SELECT decides it. */
  reader: Who;
  saw: boolean;
  item?: string;
}

export const ORDERS: string[] = data.orders;
export const VERSIONS: { pg: string; mysql: string } = data.versions;
export const NAME: Record<Who, string> = { A: "Alice", B: "Bob" };
export const KINDS: Kind[] = ["oncall", "counter", "transfer", "booking"];

export interface Level {
  id: string;
  db: "PostgreSQL" | "MySQL";
  name: string;
}
export const LEVELS: Level[] = [
  { id: "pg/READ COMMITTED", db: "PostgreSQL", name: "read committed" },
  { id: "pg/REPEATABLE READ", db: "PostgreSQL", name: "repeatable read" },
  { id: "pg/SERIALIZABLE", db: "PostgreSQL", name: "serializable" },
  { id: "mysql/READ UNCOMMITTED", db: "MySQL", name: "read uncommitted" },
  { id: "mysql/READ COMMITTED", db: "MySQL", name: "read committed" },
  { id: "mysql/REPEATABLE READ", db: "MySQL", name: "repeatable read" },
  { id: "mysql/SERIALIZABLE", db: "MySQL", name: "serializable" },
];

export const other = (w: Who): Who => (w === "A" ? "B" : "A");

/** Undoes the packing of isolation-experiments/export_orders.py. */
export function decode(order: string, packed: string): Run {
  const [body, end] = packed.split("|");
  const at = { A: 0, B: 0 };
  const steps = body.split(" ").map((token, i): Step => {
    const who = order[i] as Who;
    const m = /^([rwnc])([^~!]*)(~(\d*))?(!(\w+))?$/.exec(token);
    if (!m) throw new Error(`bad token ${token}`);
    const step: Step = { who, n: at[who]++, did: ({ r: "read", w: "write", n: "none", c: "commit" } as const)[m[1] as "r"], waited: !!m[3] };
    if (m[1] === "r" && !m[5]) step.rows = m[2] ? m[2].split("+") : [];
    if (m[4]) step.until = Number(m[4]);
    if (m[5]) step.error = m[6];
    return step;
  });
  // What a transaction does after it has failed doesn't happen.
  for (const w of ["A", "B"] as Who[]) {
    const mine = steps.filter((s) => s.who === w);
    const at = mine.findIndex((s) => s.error);
    if (at >= 0) for (const s of mine.slice(at + 1)) s.did = "gone";
  }
  return { order, steps, final: end ? end.split(",").map((p) => [p.split("=")[0], Number(p.split("=")[1])]) : [] };
}

const strings: string[] = data.strings;
const runs: Record<string, number[]> = data.runs;

export function run(kind: Kind, lock: boolean, level: string, order: number): Run {
  return decode(ORDERS[order], strings[runs[`${kind}${lock ? "+lock" : ""}/${level}`][order]]);
}

export const failed = (r: Run): Who | undefined => r.steps.find((s) => s.error)?.who;

/** For each SELECT that touched what the other wrote: did it see the write? If so the writer came first, if not the reader did. */
export function edges(kind: Kind, r: Run): Edge[] {
  if (failed(r)) return [];
  const out: Edge[] = [];
  for (const reader of ["A", "B"] as Who[]) {
    const writer = other(reader);
    const wrote = r.steps.some((s) => s.who === writer && s.did === "write");
    const reads = r.steps.filter((s) => s.who === reader && s.rows);
    if (!wrote || !reads.length) continue;
    const rows = reads[0].rows!;
    const add = (saw: boolean, item?: string) => out.push({ first: saw ? writer : reader, reader, saw, item });
    if (kind === "oncall") add(!rows.includes(NAME[writer].toLowerCase()));
    if (kind === "booking") add(rows.length > 0);
    if (kind === "counter") {
      const theirs = r.steps.find((s) => s.who === writer && s.rows)!.rows![0];
      add(Number(rows[0]) === Number(theirs) + 1);
    }
    if (kind === "transfer") {
      add(rows[0] === "10", "a");
      add(reads[1].rows![0] === "90", "b");
    }
  }
  return out;
}

/** Wrong means that each has to come before the other, so no serial order explains what they read. */
export function verdict(kind: Kind, r: Run): Verdict {
  const firsts = new Set(edges(kind, r).map((e) => e.first));
  if (firsts.size > 1) return "wrong";
  if (failed(r)) return "failed";
  return r.steps.some((s) => s.waited) ? "waited" : "right";
}

/** One sentence on how it ended. */
export function ending(kind: Kind, r: Run): string {
  const f = Object.fromEntries(r.final);
  const names = r.final.filter(([, n]) => n).map(([k]) => k[0].toUpperCase() + k.slice(1));
  const loser = failed(r);
  const again = loser ? ` ${NAME[loser]}’s transaction failed and has to be retried.` : "";
  if (kind === "oncall") return (names.length ? `${names.join(" and ")} ${names.length > 1 ? "are" : "is"} still on call.` : "Nobody is on call.") + again;
  if (kind === "counter") return `n is ${f.n}${loser ? "" : f.n === 102 ? " after two increments" : " after two increments, so one is lost"}.${again}`;
  if (kind === "booking") return (names.length > 1 ? "The room is booked twice at 9." : `${names[0]} has the room at 9.`) + again;
  const sum = r.steps.filter((s) => s.who === "B" && s.rows).reduce((t, s) => t + Number(s.rows![0]), 0);
  if (loser === "B") return `The transfer is done.${again}`;
  return sum === 100 ? "Bob’s total is 100." : `Bob’s total is ${sum}. The two accounts hold 100.`;
}

/** Why each had to come first, for the figure's last lines. */
export function reason(kind: Kind, e: Edge): string {
  const writer = other(e.reader);
  const what = kind === "transfer" ? `reading of <i>${e.item}</i>` : "SELECT";
  return `${NAME[e.reader]}’s ${what} ${e.saw ? "saw" : "missed"} ${NAME[writer]}’s ${kind === "booking" ? "INSERT" : "UPDATE"}, so ${NAME[e.first]} must come first.`;
}

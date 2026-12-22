// A look-aside cache in front of a database, with one key x. Three readers and
// one writer run in a loop; the reader of the page is the scheduler and picks
// which client takes its next operation. Readers run the look-aside read path
// (get; on a miss, SELECT and then set) and then start again; the writer runs
// UPDATE and then DELETE and then starts again. The same schedule runs under
// three cache protocols at once, matching the Lua scripts in the note's Redis
// harness:
//
//   plain  get, SELECT, set: any fill is stored.
//   token  a miss returns a lease token; DELETE invalidates every outstanding
//          token; a fill is stored only with a valid token, and a stored fill
//          consumes the key's tokens.
//   lease  token, plus at most one outstanding token per key: a reader that
//          misses while a token is out is told to wait and retries later
//          (the rate limit of Nishtala et al., NSDI 2013, section 3.2.1).
//
// Staleness follows the note's measurement: a value is stale when it is older
// than a version whose cache delete has completed. A hit between the writer's
// commit and its delete returns an older version than the database holds, but
// no protocol here prevents it; it is reported apart, as the window.
//
// Nothing here touches the DOM, so the tests and the build run it in Node.

export type Mode = "plain" | "token" | "lease";
export const MODES: Mode[] = ["plain", "token", "lease"];
export const MODE_LABELS: Record<Mode, string> = { plain: "Plain", token: "Tokens", lease: "Tokens + wait" };

export type Role = "reader" | "writer";
export type Phase = "get" | "retry" | "db" | "set" | "update" | "delete";

export interface ClientSpec {
  id: string;
  role: Role;
}

export const CLIENTS: ClientSpec[] = [
  { id: "R1", role: "reader" },
  { id: "R2", role: "reader" },
  { id: "R3", role: "reader" },
  { id: "W", role: "writer" },
];

/** x starts cached, at the version the database holds. */
export const START = { cache: 1, db: 1 };

/** The most moves one schedule may hold; the log scrolls, and this keeps it bounded. */
export const MAX_MOVES = 40;

export interface Client {
  id: string;
  role: Role;
  phase: Phase;
  token: number | null;
  val: number | null; // the version this reader read from the database
}

export interface World {
  cache: number | null; // cached version of x, or null when absent
  db: number; // version of x in the database
  deleted: number; // newest version whose cache delete has completed
  tokens: number[]; // outstanding lease tokens for x
  nextToken: number;
  dbReads: number;
  rejected: number;
  waits: number;
  staleSets: number; // fills that stored a version older than `deleted`
  staleReads: number; // hits that returned a version older than `deleted`
}

/** bad: a stale set or stale read; good: a fresh hit or a rejected stale fill; wait: told to retry; window: a hit inside the commit-to-delete window. */
export type Tone = "plain" | "good" | "bad" | "wait" | "window";

export interface Step {
  actor: string;
  action: string; // what the client did
  result: string; // what came back, or "" when nothing does
  tone: Tone;
  note: string; // one sentence explaining the step
}

export interface Lane {
  world: World;
  clients: Client[];
}

export interface Move {
  actor: string;
  steps: Record<Mode, Step>;
}

export interface Run {
  lanes: Record<Mode, Lane>;
  moves: Move[];
}

const v = (n: number) => `v${n}`;

export function lane(): Lane {
  return {
    world: { cache: START.cache, db: START.db, deleted: START.db, tokens: [], nextToken: 1, dbReads: 0, rejected: 0, waits: 0, staleSets: 0, staleReads: 0 },
    clients: CLIENTS.map((c) => ({ id: c.id, role: c.role, phase: c.role === "writer" ? "update" : "get", token: null, val: null })),
  };
}

/** The next action of a client, as shown before it runs. */
export function nextAction(c: Client, w: World, mode: Mode): string {
  switch (c.phase) {
    case "update":
      return `UPDATE ${v(w.db + 1)}`;
    case "delete":
      return "DELETE x";
    case "get":
      return "get x";
    case "retry":
      return "retry get";
    case "db":
      return "SELECT x";
    case "set":
      return mode === "plain" ? `set ${v(c.val as number)}` : `set ${v(c.val as number)} (t${c.token})`;
  }
}

/** Advances one client by one operation, mutating world and client, and describes it. */
export function stepClient(w: World, c: Client, mode: Mode): Step {
  const action = nextAction(c, w, mode);
  const base = { actor: c.id, action };
  switch (c.phase) {
    case "update": {
      w.db += 1;
      c.phase = "delete";
      return { ...base, result: "", tone: "plain", note: `${c.id} commits ${v(w.db)} to the database; x is still cached until the delete.` };
    }
    case "delete": {
      const voided = w.tokens.slice();
      w.cache = null;
      w.tokens = [];
      w.deleted = w.db;
      c.phase = "update";
      const res = mode !== "plain" && voided.length ? `voids t${voided.join(", t")}` : "";
      const note =
        mode !== "plain" && voided.length
          ? `The delete removes x and invalidates token ${voided.join(" and ")}, so a fill that carries it will be rejected.`
          : `${c.id} deletes x from the cache.`;
      return { ...base, result: res, tone: "plain", note };
    }
    case "get":
    case "retry": {
      if (w.cache !== null) {
        const got = w.cache;
        c.phase = "get";
        if (got < w.deleted) {
          w.staleReads += 1;
          return {
            ...base,
            result: `hit ${v(got)}`,
            tone: "bad",
            note: `${c.id} is served ${v(got)} from the cache, although the delete that followed the write of ${v(w.deleted)} has completed: a stale read.`,
          };
        }
        if (got < w.db) {
          return {
            ...base,
            result: `hit ${v(got)}`,
            tone: "window",
            note: `${c.id} is served ${v(got)} while the database holds ${v(w.db)}; the writer has committed but not yet deleted x, a window no protocol here closes.`,
          };
        }
        return { ...base, result: `hit ${v(got)}`, tone: "good", note: `${c.id} is served the current value ${v(got)} from the cache.` };
      }
      if (mode === "plain") {
        c.phase = "db";
        return { ...base, result: "miss", tone: "plain", note: `${c.id} misses and will read the database.` };
      }
      if (mode === "lease" && w.tokens.length > 0) {
        c.phase = "retry";
        w.waits += 1;
        return {
          ...base,
          result: "wait",
          tone: "wait",
          note: `Token ${w.tokens[0]} is still out, so the cache tells ${c.id} to wait briefly and retry instead of reading the database.`,
        };
      }
      const t = w.nextToken++;
      w.tokens.push(t);
      c.token = t;
      c.phase = "db";
      return { ...base, result: `miss, t${t}`, tone: "plain", note: `${c.id} misses and receives lease token ${t} with the miss.` };
    }
    case "db": {
      c.val = w.db;
      w.dbReads += 1;
      c.phase = "set";
      return { ...base, result: v(w.db), tone: "plain", note: `${c.id} reads ${v(w.db)} from the database.` };
    }
    case "set": {
      const val = c.val as number;
      c.phase = "get";
      const ok = mode === "plain" || (c.token !== null && w.tokens.includes(c.token));
      c.token = null;
      if (ok) {
        w.cache = val;
        if (mode !== "plain") w.tokens = [];
        if (val < w.deleted) {
          w.staleSets += 1;
          return {
            ...base,
            result: "stored",
            tone: "bad",
            note: `The cache stores ${v(val)} after the delete that followed the write of ${v(w.deleted)}: a stale set, which stays until the next delete of x.`,
          };
        }
        return {
          ...base,
          result: "stored",
          tone: "plain",
          note: val < w.db ? `The cache stores ${v(val)}; the writer's pending delete will remove it.` : `The cache stores ${v(val)}.`,
        };
      }
      w.rejected += 1;
      return {
        ...base,
        result: "rejected",
        tone: "good",
        note:
          val < w.db
            ? `The token was invalidated by a delete, so the cache rejects the old value ${v(val)}.`
            : `Another reader's fill already consumed the key's tokens, so this fill is rejected.`,
      };
    }
  }
}

export function start(): Run {
  return { lanes: { plain: lane(), token: lane(), lease: lane() }, moves: [] };
}

export const isClient = (id: unknown): id is string => typeof id === "string" && CLIENTS.some((c) => c.id === id);

/** Runs one client's next operation under every protocol. */
export function move(run: Run, id: string): void {
  if (!isClient(id) || run.moves.length >= MAX_MOVES) return;
  const steps = {} as Record<Mode, Step>;
  for (const mode of MODES) {
    const l = run.lanes[mode];
    steps[mode] = stepClient(l.world, l.clients.find((c) => c.id === id) as Client, mode);
  }
  run.moves.push({ actor: id, steps });
}

/** Replays a schedule of client ids from the start. */
export function play(schedule: readonly string[]): Run {
  const run = start();
  for (const id of schedule) move(run, id);
  return run;
}

export interface Example {
  label: string;
  schedule: string[];
}

/** Two schedules that produce the races the note describes. */
export const EXAMPLES: Record<string, Example> = {
  "stale-set": {
    label: "Stale set",
    // W writes v2 and deletes; R1 misses and reads v2; W writes v3 and deletes; R1 fills v2; R2 reads.
    schedule: ["W", "W", "R1", "R1", "W", "W", "R1", "R2"],
  },
  herd: {
    label: "Herd",
    // W writes and deletes; every reader misses before any of them fills.
    schedule: ["W", "W", "R1", "R2", "R3", "R1", "R2", "R3", "R1", "R2", "R3"],
  },
};
export const EXAMPLE_KEYS = Object.keys(EXAMPLES);
export const exampleKey = (v: unknown): string => (typeof v === "string" && v in EXAMPLES ? v : "stale-set");

/** Parses a schedule from a data attribute, keeping only known client ids. */
export const parseSchedule = (s: unknown): string[] =>
  typeof s === "string" ? s.split(/[\s,]+/).filter(isClient).slice(0, MAX_MOVES) : [];

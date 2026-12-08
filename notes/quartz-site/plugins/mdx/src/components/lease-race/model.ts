// A look-aside cache in front of a database, with one key x, stepped one
// client operation at a time. Readers run the look-aside read path (get; on a
// miss, SELECT and then set); the writer runs UPDATE and then DELETE. Three
// cache protocols, matching the Lua scripts in the note's Redis harness:
//
//   plain  get, SELECT, set: any fill is stored.
//   token  a miss returns a lease token; DELETE invalidates every outstanding
//          token; a fill is stored only with a valid token, and a stored fill
//          consumes the key's tokens.
//   lease  token, plus at most one outstanding token per key: a reader that
//          misses while a token is out is told to wait and retries later
//          (the rate limit of Nishtala et al., NSDI 2013, section 3.2.1).
//
// Nothing here touches the DOM, so the tests and the build run it in Node.

export type Mode = "plain" | "token" | "lease";
export const MODES: Mode[] = ["plain", "token", "lease"];
export const MODE_LABELS: Record<Mode, string> = { plain: "Plain", token: "Tokens", lease: "Tokens + wait" };

export type Role = "reader" | "writer";
export type Phase = "get" | "retry" | "db" | "set" | "update" | "delete" | "done";

export interface Client {
  id: string;
  role: Role;
  phase: Phase;
  token: number | null;
  val: number | null; // the version this reader read from the database
  got: number | null; // the version this reader returned to its caller
}

export interface World {
  cache: number | null; // cached version of x, or null when absent
  db: number; // version of x in the database
  tokens: number[]; // outstanding lease tokens for x
  nextToken: number;
  dbReads: number;
  rejected: number;
}

export type Tone = "plain" | "good" | "bad" | "wait";

export interface Step {
  actor: string;
  role: Role;
  action: string; // what the client does, known before it runs
  result: string; // what came back
  tone: Tone;
  note: string; // one sentence explaining the step
}

export interface Snapshot {
  world: World;
  clients: Client[];
}

export interface Scenario {
  label: string;
  cache: number | null;
  db: number;
  clients: { id: string; role: Role }[];
  /** Client ids that take the first steps, in order; after it, unfinished clients take turns. */
  prefix: string[];
  intro: string;
}

export const SCENARIOS: Record<string, Scenario> = {
  "stale-set": {
    label: "Stale set",
    cache: null,
    db: 1,
    clients: [
      { id: "R1", role: "reader" },
      { id: "W", role: "writer" },
      { id: "R2", role: "reader" },
    ],
    prefix: ["R1", "R1", "W", "W", "R1"],
    intro: "x is not cached. R1 misses and reads v1; before R1 fills the cache, W writes v2 and deletes x.",
  },
  herd: {
    label: "Thundering herd",
    cache: 1,
    db: 1,
    clients: [
      { id: "W", role: "writer" },
      { id: "R1", role: "reader" },
      { id: "R2", role: "reader" },
      { id: "R3", role: "reader" },
    ],
    prefix: ["W", "W"],
    intro: "x is cached as v1 and read by three readers. W writes v2 and deletes x; then the readers take turns.",
  },
};

export const SCENARIO_KEYS = Object.keys(SCENARIOS);
export const DEFAULT_SCENARIO = "stale-set";

export const scenarioKey = (v: unknown): string => (typeof v === "string" && v in SCENARIOS ? v : DEFAULT_SCENARIO);
export const modeKey = (v: unknown): Mode => (typeof v === "string" && (MODES as string[]).includes(v) ? (v as Mode) : "plain");

export function initial(s: Scenario): Snapshot {
  return {
    world: { cache: s.cache, db: s.db, tokens: [], nextToken: 1, dbReads: 0, rejected: 0 },
    clients: s.clients.map((c) => ({
      id: c.id,
      role: c.role,
      phase: c.role === "writer" ? "update" : "get",
      token: null,
      val: null,
      got: null,
    })),
  };
}

const v = (n: number) => `v${n}`;

/** Advances one client by one operation, mutating world and client, and describes it. */
export function stepClient(w: World, c: Client, mode: Mode): Step {
  const base = { actor: c.id, role: c.role };
  switch (c.phase) {
    case "update": {
      w.db += 1;
      c.phase = "delete";
      return { ...base, action: `UPDATE x = ${v(w.db)}`, result: "", tone: "plain", note: `W commits ${v(w.db)} to the database.` };
    }
    case "delete": {
      const voided = w.tokens.slice();
      w.cache = null;
      w.tokens = [];
      c.phase = "done";
      const res = mode !== "plain" && voided.length ? `voids token ${voided.join(", ")}` : "";
      const note =
        voided.length && mode !== "plain"
          ? `The delete removes x and invalidates token ${voided.join(" and ")}, so a fill that carries it will be rejected.`
          : mode === "plain"
            ? "W deletes x from the cache."
            : "W deletes x from the cache; no lease token is out, so none is invalidated.";
      return { ...base, action: "DELETE x", result: res, tone: "plain", note };
    }
    case "get":
    case "retry": {
      const action = c.phase === "retry" ? "retry get x" : "get x";
      if (w.cache !== null) {
        c.got = w.cache;
        c.phase = "done";
        const stale = w.cache < w.db;
        return {
          ...base,
          action,
          result: `hit ${v(w.cache)}`,
          tone: stale ? "bad" : "good",
          note: stale
            ? `${c.id} is served ${v(w.cache)} from the cache, although the database has held ${v(w.db)} since before this read began.`
            : `${c.id} is served the current value ${v(w.cache)} from the cache.`,
        };
      }
      if (mode === "plain") {
        c.phase = "db";
        return { ...base, action, result: "miss", tone: "plain", note: `${c.id} misses and will read the database.` };
      }
      if (mode === "lease" && w.tokens.length > 0) {
        c.phase = "retry";
        return {
          ...base,
          action,
          result: "wait",
          tone: "wait",
          note: `Token ${w.tokens[0]} is still out, so the cache tells ${c.id} to wait briefly and retry instead of reading the database.`,
        };
      }
      const t = w.nextToken++;
      w.tokens.push(t);
      c.token = t;
      c.phase = "db";
      return { ...base, action, result: `miss, token ${t}`, tone: "plain", note: `${c.id} misses and receives lease token ${t} with the miss.` };
    }
    case "db": {
      c.val = w.db;
      w.dbReads += 1;
      c.phase = "set";
      return { ...base, action: "SELECT x", result: v(w.db), tone: "plain", note: `${c.id} reads ${v(w.db)} from the database.` };
    }
    case "set": {
      const val = c.val as number;
      c.phase = "done";
      c.got = val;
      const action = mode === "plain" ? `set x = ${v(val)}` : `set x = ${v(val)}, token ${c.token}`;
      const ok = mode === "plain" || (c.token !== null && w.tokens.includes(c.token));
      if (ok) {
        w.cache = val;
        if (mode !== "plain") w.tokens = [];
        const stale = val < w.db;
        return {
          ...base,
          action,
          result: "stored",
          tone: stale ? "bad" : "plain",
          note: stale
            ? `The cache stores ${v(val)} after the delete of x, while the database holds ${v(w.db)}: a stale set.`
            : `The cache stores ${v(val)}.`,
        };
      }
      w.rejected += 1;
      return {
        ...base,
        action,
        result: "rejected",
        tone: "good",
        note:
          val < w.db
            ? `Token ${c.token} was invalidated by the delete, so the cache rejects the old value ${v(val)}.`
            : `Another reader's fill already consumed the key's tokens, so this fill is rejected.`,
      };
    }
    default:
      throw new Error(`client ${c.id} has finished`);
  }
}

/** The next action of a client, as shown before it runs. */
export function nextAction(c: Client, w: World, mode: Mode): string {
  switch (c.phase) {
    case "update":
      return `UPDATE x = ${v(w.db + 1)}`;
    case "delete":
      return "DELETE x";
    case "get":
      return "get x";
    case "retry":
      return "retry get x";
    case "db":
      return "SELECT x";
    case "set":
      return mode === "plain" ? `set x = ${v(c.val as number)}` : `set x = ${v(c.val as number)}, token ${c.token}`;
    default:
      return "";
  }
}

const clone = (s: Snapshot): Snapshot => ({
  world: { ...s.world, tokens: s.world.tokens.slice() },
  clients: s.clients.map((c) => ({ ...c })),
});

export interface Trace {
  scenario: string;
  mode: Mode;
  steps: Step[];
  /** states[i] is the state after i steps; states.length = steps.length + 1. */
  states: Snapshot[];
}

/** Runs a scenario to completion: the prefix first, then unfinished clients in turn. */
export function trace(key: string, mode: Mode): Trace {
  const s = SCENARIOS[key];
  let cur = initial(s);
  const states = [clone(cur)];
  const steps: Step[] = [];
  const byId = (id: string) => cur.clients.find((c) => c.id === id) as Client;
  for (const id of s.prefix) {
    steps.push(stepClient(cur.world, byId(id), mode));
    states.push(clone(cur));
  }
  let turn = 0;
  for (let guard = 0; guard < 200; guard++) {
    const live = cur.clients.filter((c) => c.phase !== "done");
    if (live.length === 0) break;
    const c = live[turn % live.length];
    const before = live.length;
    steps.push(stepClient(cur.world, c, mode));
    states.push(clone(cur));
    // A client that finished leaves the rotation; the next one keeps its slot.
    if (cur.clients.filter((x) => x.phase !== "done").length === before) turn += 1;
  }
  cur = states[states.length - 1];
  return { scenario: key, mode, steps, states };
}

/** The largest number of steps over every scenario and mode, for reserving rows. */
export function maxSteps(): number {
  let n = 0;
  for (const k of SCENARIO_KEYS) for (const m of MODES) n = Math.max(n, trace(k, m).steps.length);
  return n;
}

export interface Outcome {
  text: string;
  tone: "good" | "bad";
}

/** One sentence on how the scenario ended under this protocol. */
export function outcome(t: Trace): Outcome {
  const last = t.states[t.states.length - 1];
  const w = last.world;
  const readers = last.clients.filter((c) => c.role === "reader");
  if (t.scenario === "herd") {
    const n = readers.length;
    const tone = w.dbReads > 1 ? "bad" : "good";
    return {
      text: `${n} readers, 1 write: ${w.dbReads} database ${w.dbReads === 1 ? "read" : "reads"} to refill x.${
        w.rejected ? ` ${w.rejected} redundant ${w.rejected === 1 ? "fill was" : "fills were"} rejected.` : ""
      }`,
      tone,
    };
  }
  if (w.cache !== null && w.cache < w.db) {
    return { text: `The cache keeps v${w.cache} while the database holds v${w.db}, until the next write to x deletes it.`, tone: "bad" };
  }
  const last2 = readers[readers.length - 1];
  return { text: `The rejected fill left x uncached, so ${last2.id} missed and loaded v${last2.got}; cache and database agree.`, tone: "good" };
}

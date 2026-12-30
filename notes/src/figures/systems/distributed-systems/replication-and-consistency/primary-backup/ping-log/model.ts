// Three servers, a view service and one client, one step a second. The policy
// is the view service's judgement: it sees the pings and nothing else, and
// names the next view. Everything else (who holds which key, which writes were
// acknowledged) is kept apart from what the policy can see.

export type Server = 0 | 1 | 2;
export interface View {
  num: number;
  primary: Server;
  backup: Server | null;
}
/** What one server sent in one second: a view number, or null for silence. */
export type Ping = number | null;

/** What the view service knows when a second's pings are in and it is about to answer them. */
export interface Seen {
  /** pings[s][i]: server s in second i + 1. */
  pings: Ping[][];
  view: View;
  /** The primary of this view has pinged with its number. */
  acked: boolean;
}
export type Policy = (seen: Seen) => { primary: Server; backup: Server | null } | null;

export interface Fault {
  server: Server;
  from: number;
  /** Last silent second. For a restart between two pings: from - 1. */
  to: number;
  /** The server lost its memory, and starts again when the silence ends. */
  restart: boolean;
}

export interface World {
  seconds: number;
  /** Keys in the store, on both servers of view 1, before second 1. */
  before: number;
  /** Keys copied to a new backup in a second. */
  copyRate: number;
  faults: Fault[];
  /** The view service answers a primary that sends 0 as if nothing had happened, and the primary serves. */
  overlooksZero?: boolean;
}

export interface Run {
  pings: Ping[][];
  /** The view in force during each second. The second's pings end it. */
  views: View[];
  /** Whether that second's write was acknowledged. */
  acks: boolean[];
  /** Keys on each server at the end of each second. */
  holds: Set<number>[][];
  /** Keys acknowledged up to the end of each second. */
  acknowledged: number[][];
  /** When that second's decision was made, some server of the view held every acknowledged key. */
  intact: boolean[];
}

export function run(world: World, policy: Policy): Run {
  const all = Array.from({ length: world.before }, (_, i) => -i - 1);
  const holds = [new Set(all), new Set(all), new Set<number>()];
  // Restarted, and no copy since. Unless the view service overlooks it, such a
  // server isn't told that it is the primary, so it doesn't serve.
  const blank = [false, false, false];
  let view: View = { num: 1, primary: 0, backup: 1 };
  let acked = true;
  // The newest view each server has heard of, and the number it sends.
  const heard = [view, view, view];
  const sends = [1, 1, 1];
  // The view whose backup has a full copy, and how much of the next copy is done.
  let ready = 1;
  let copied = 0;
  const out: Run = { pings: [[], [], []], views: [], acks: [], holds: [], acknowledged: [], intact: [] };
  const told = [...all];

  for (let t = 1; t <= world.seconds; t++) {
    const up = [0, 1, 2].map((s) => !world.faults.some((f) => f.server === s && t >= f.from && t <= f.to));
    for (const f of world.faults) {
      if (!f.restart || t !== f.to + 1) continue;
      holds[f.server] = new Set();
      heard[f.server] = { num: 0, primary: f.server, backup: null };
      sends[f.server] = 0;
      blank[f.server] = true;
      if (view.primary === f.server || view.backup === f.server) copied = 0;
    }
    out.views.push(view);

    // A copy, or a client's write: never both in one second.
    const { primary: p, backup: b } = view;
    const together = up[p] && heard[p].num === view.num && (b === null || (up[b] && heard[b].num === view.num));
    let ok = together && ready === view.num;
    if (together && !ok) {
      if (b === null) {
        ready = view.num;
        ok = true;
      } else if ((copied += world.copyRate) >= holds[p].size) {
        holds[b] = new Set(holds[p]);
        blank[b] = false;
        ready = view.num;
      }
    }
    if (ok) {
      holds[p].add(t);
      if (b !== null) holds[b].add(t);
      told.push(t);
    }
    out.acks.push(ok);
    out.holds.push(holds.map((h) => new Set(h)));
    out.acknowledged.push([...told]);

    // Pings. A primary takes up a view only once its backup has the whole store.
    for (const s of [0, 1, 2] as const) {
      const { num, primary } = heard[s];
      if (primary !== s || ready === num) sends[s] = num;
      out.pings[s].push(up[s] ? sends[s] : null);
      if (up[s] && s === view.primary && sends[s] === view.num) acked = true;
    }
    const members = view.backup === null ? [view.primary] : [view.primary, view.backup];
    out.intact.push(members.some((s) => told.every((k) => holds[s].has(k))));
    // The view service decides, and answers the pings.
    const next = policy({ pings: out.pings, view, acked });
    if (next) {
      view = { num: view.num + 1, ...next };
      acked = false;
      copied = 0;
    }
    const lost = blank[view.primary] && !world.overlooksZero;
    for (const s of [0, 1, 2]) if (up[s] && !(lost && s === view.primary)) heard[s] = view;
  }
  return out;
}

/** Keys that clients were told are saved and the primary doesn't have. */
export const missing = (r: Run, i: number): number => r.acknowledged[i].filter((k) => !r.holds[i][r.views[i].primary].has(k)).length;

// ---- The three logs

export const NOW = 10;
export const END = 16;
export type Choice = "none" | "promote" | "wait";
export const LOGS = ["a", "b", "c"] as const;
export type Log = (typeof LOGS)[number];

const gone: Fault = { server: 1, from: 3, to: 99, restart: false };
const cut: Fault = { server: 0, from: 9, to: 12, restart: false };
const WORLDS: Record<Log, World> = {
  a: { seconds: END, before: 8, copyRate: 20, faults: [gone, cut] },
  b: { seconds: END, before: 8, copyRate: 1.8, faults: [gone, cut] },
  c: { seconds: END, before: 8, copyRate: 20, faults: [{ server: 0, from: NOW, to: NOW - 1, restart: true }], overlooksZero: true },
};

/** The night's view service: it does the routine changes, and the reader the one at NOW. */
const script = (log: Log, choice: Choice): Policy => ({ pings, view, acked }) => {
  const t = pings[0].length;
  if (log !== "c" && t === 4) return { primary: 0, backup: 2 };
  if (t === NOW && choice === "promote") return log === "c" ? { primary: 1, backup: 2 } : { primary: 2, backup: null };
  // A server that comes back is made the backup, if there is none.
  if (view.backup === null && acked && pings[0].at(-1) !== null) return { primary: view.primary, backup: 0 };
  return null;
};

export const play = (log: Log, choice: Choice): Run => run(WORLDS[log], script(log, choice));

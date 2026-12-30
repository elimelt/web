// The game's rules. A game is the list of drops made so far: everything on
// the board follows from it, so the text, the player and the tests all start
// from the same function.

import data from "./data.json" with { type: "json" };

export interface Request {
  at: number; // seconds from the start of the slice
  who: string;
  size: number; // thousand tokens
}
/** One conversation's stay in memory: from request `from` until the drop made at request `to`. */
export interface Stay {
  who: string;
  from: number;
  to: number;
  dropped: boolean;
}
export interface Board {
  /** The request being served; all of them are, once the game is over. */
  now: number;
  over: boolean;
  /** Conversations that may go, the longest silent first. Empty when nothing has to. */
  choices: string[];
  /** Held in memory, in thousand tokens. */
  held: Map<string, { size: number; last: number; uses: number }>;
  /** Tokens reused by each request served so far. */
  hits: number[];
  stays: Stay[];
}

export const ROOM = data.room;
export const REQUESTS: Request[] = data.requests.map(([at, who, size]) => ({ at, who, size }) as Request);
export const NAMES = [...new Set(REQUESTS.map((r) => r.who))];
export const IDEAL = data.ideal.map(([, who]) => who as string);
export const BEST = data.best;

export const total = (b: Board): number => [...b.held.values()].reduce((sum, h) => sum + h.size, 0);
export const reused = (b: Board): number => b.hits.reduce((sum, h) => sum + h, 0);

/** Serves requests until one doesn't fit and no drop is left to make room for it. */
export function board(drops: readonly string[], requests = REQUESTS, room = ROOM): Board {
  const b: Board = { now: 0, over: false, choices: [], held: new Map(), hits: [], stays: [] };
  const open = new Map<string, Stay>();
  let next = 0;
  for (const [k, { who, size }] of requests.entries()) {
    b.now = k;
    const before = b.held.get(who);
    b.hits.push(before ? Math.min(before.size, size) : 0);
    b.held.delete(who); // back in as the latest
    b.held.set(who, { size, last: k, uses: (before?.uses ?? 0) + 1 });
    if (!before) {
      const stay = { who, from: k, to: requests.length - 1, dropped: false };
      open.set(who, stay);
      b.stays.push(stay);
    }
    while (total(b) > room) {
      const choices = [...b.held.keys()].filter((x) => x !== who);
      // With one candidate there is nothing to choose.
      const out = choices.length === 1 ? choices[0] : drops[next++];
      if (out === undefined || !choices.includes(out)) {
        for (const s of open.values()) s.to = k;
        return { ...b, choices };
      }
      b.held.delete(out);
      Object.assign(open.get(out)!, { to: k, dropped: true });
      open.delete(out);
    }
  }
  return { ...b, over: true };
}

/** The drops of a rule that looks only at the past. */
export function by(rule: (b: Board) => string, requests = REQUESTS, room = ROOM): string[] {
  const drops: string[] = [];
  for (let b = board(drops, requests, room); !b.over; b = board(drops, requests, room)) drops.push(rule(b));
  return drops;
}
export const longestSilent = (b: Board): string => b.choices[0];

/** The ideal drops, without the ones that were no choice. */
export function ideal(): string[] {
  const left = [...IDEAL];
  return by((b) => {
    // Forced drops are in the recorded list too: skip to the next one that is a choice now.
    while (left.length && !b.choices.includes(left[0])) left.shift();
    return left.shift() ?? b.choices[0];
  });
}

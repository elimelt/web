// Clients that commit back to back on one log. A commit that finds the log idle
// starts a flush, which carries every record written by then. One that arrives
// during a flush waits, and the next flush takes everyone who is waiting.

/** Microseconds, from the note's measurements with one client: 163 per commit, 114 of them in the flush. */
export const FLUSH = 114;
export const WORK = 163 - FLUSH;

export interface Commit {
  client: number;
  /** Starts its statement, has its commit record in the log, is on a flush, is acknowledged. */
  begin: number;
  ready: number;
  aboard: number;
  done: number;
  flush: number;
}
export interface Run {
  commits: Commit[];
  flushes: { start: number; carried: number }[];
}

/** A small seeded generator: statements take between half and one and a half times WORK. */
function random(seed: number): () => number {
  let x = seed;
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
    return x / 2 ** 32;
  };
}

export function simulate(clients: number, until: number, seed = 7): Run {
  const r = random(seed);
  const work = () => WORK * (0.5 + r());
  // Everyone's next commit: when its statement began and when its record is ready.
  // The clients begin spread over the time of two flushes.
  const next = Array.from({ length: clients }, (_, i) => {
    const begin = (i * 2 * FLUSH) / clients;
    return { begin, ready: begin + work() };
  });
  const run: Run = { commits: [], flushes: [] };
  let free = 0;
  while (free < until) {
    const start = Math.max(free, Math.min(...next.map((c) => c.ready)));
    const done = start + FLUSH;
    let carried = 0;
    next.forEach((c, client) => {
      if (c.ready > start) return;
      run.commits.push({ client, ...c, aboard: start, done, flush: run.flushes.length });
      next[client] = { begin: done, ready: done + work() };
      carried++;
    });
    run.flushes.push({ start, carried });
    free = done;
  }
  return run;
}

/** Commits per flush over a long run, without the start. */
export function average(clients: number): number {
  const f = simulate(clients, 200_000).flushes.slice(10);
  return f.reduce((s, x) => s + x.carried, 0) / f.length;
}

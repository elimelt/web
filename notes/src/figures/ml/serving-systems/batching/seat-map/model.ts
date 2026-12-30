// The loop in serve.py, with either of its `if` lines deleted or kept, run on
// answer lengths: who sits in which seat, from when to when.

export interface Rule {
  /** `if not batch:` is deleted, so waiting requests join at every pass. */
  join: boolean;
  /** `if all(r.done ...):` is deleted, so finished requests leave at every pass. */
  leave: boolean;
}

export interface Stay {
  seat: number;
  request: number;
  /** Seconds. The answer is finished at `done`; the seat is given up at `out`. */
  from: number;
  done: number;
  out: number;
  /** The last answer of its batch to finish, when others had to wait for it. */
  last: boolean;
}

export interface Trace {
  stays: Stay[];
  passes: number;
  /** Share of seats, over all passes, that wrote a token somebody asked for. */
  used: number;
  seconds: number;
  tokens: number;
}

interface Seated {
  seat: number;
  request: number;
  left: number;
  stay: Stay;
}

/**
 * Serves `answers` in order, all of them waiting at the start. `ms[n - 1]` is the
 * time of a pass over n requests. Ends with the first pass that starts after
 * `until` seconds, or with nobody waiting.
 */
export function serve(answers: readonly number[], seats: number, rule: Rule, ms: readonly number[], until = Infinity): Trace {
  const stays: Stay[] = [];
  let batch: Seated[] = [];
  let free = Array.from({ length: seats }, (_, i) => i);
  let next = 0;
  let now = 0;
  let passes = 0;
  let tokens = 0;
  while (now < until) {
    if (rule.join || !batch.length) {
      while (next < answers.length && batch.length < seats) {
        const stay = { seat: free.shift()!, request: next, from: now, done: Infinity, out: Infinity, last: false };
        stays.push(stay);
        batch.push({ seat: stay.seat, request: next, left: answers[next], stay });
        next++;
      }
    }
    if (next >= answers.length) break;
    now += ms[batch.length - 1] / 1000;
    passes++;
    for (const r of batch) {
      if (r.left-- > 0) tokens++;
      if (r.left === 0) r.stay.done = now;
    }
    const over = batch.every((r) => r.left <= 0);
    if (over && !(rule.join && rule.leave)) for (const r of batch) r.stay.last ||= r.left === 0;
    if (rule.leave || over) {
      for (const r of batch) if (r.left <= 0) r.stay.out = now;
      free = [...free, ...batch.filter((r) => r.left <= 0).map((r) => r.seat)].sort((a, b) => a - b);
      batch = batch.filter((r) => r.left > 0);
    }
  }
  return { stays, passes, used: tokens / (passes * seats), seconds: now, tokens };
}

/** The name replay.py gives a rule. */
export const nameOf = ({ join, leave }: Rule): "printed" | "join" | "leave" | "both" => (join ? (leave ? "both" : "join") : leave ? "leave" : "printed");

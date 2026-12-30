// The recorded states of the memory figure, laid out in rows of 1 GiB.
// data.json comes from measure_promises.py: averages over five 10-minute
// windows of real requests, and every running request at one step, with the
// place in memory that a first-fit allocator gave it.

import data from "./data.json" with { type: "json" };

export interface State {
  name: string;
  /** Requests running at once, on average. */
  running: number;
  /** Share of memory that holds K,V, on average. */
  used: number;
  /** Times a request was sent back to the queue, per 100 requests. */
  back: number;
  /** Tokens computed a second time, per request. */
  again: number;
  /** [address, prompt, answer so far, room still empty] of each running request, in tokens. */
  requests: number[][];
}

export const STATES = data.states as State[];
/** Tokens of K,V in 1 GiB, one row of the picture. */
export const ROW = 8192;
export const ROWS = data.budget / ROW;
/** The fixed promises, in the order of the slider. */
export const PROMISES = STATES.filter((s) => /^\d+$/.test(s.name)).map((s) => s.name);

export const stateOf = (name: string): State => {
  const s = STATES.find((x) => x.name === name);
  if (!s) throw new Error(`no state ${name}`);
  return s;
};

export interface Piece {
  row: number;
  from: number;
  to: number;
}

/** Cuts the slots [from, to) at the ends of rows. */
export function cut(from: number, to: number): Piece[] {
  const out: Piece[] = [];
  for (let at = from; at < to; ) {
    const row = Math.floor(at / ROW);
    const end = Math.min(to, (row + 1) * ROW);
    out.push({ row, from: at - row * ROW, to: end - row * ROW });
    at = end;
  }
  return out;
}

export interface Picture {
  prompt: Piece[];
  answer: Piece[];
  empty: Piece[];
  /** Where each request starts. */
  starts: Piece[];
}

/** Every request at its address in memory. */
export function layout(requests: number[][]): Picture {
  const p: Picture = { prompt: [], answer: [], empty: [], starts: [] };
  for (const [address, prompt, answer, empty] of requests) {
    let at = address;
    p.starts.push({ row: Math.floor(at / ROW), from: at % ROW, to: at % ROW });
    p.prompt.push(...cut(at, (at += prompt)));
    p.answer.push(...cut(at, (at += answer)));
    p.empty.push(...cut(at, (at += empty)));
  }
  return p;
}

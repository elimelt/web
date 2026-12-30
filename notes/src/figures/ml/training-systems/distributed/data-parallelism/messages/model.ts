// A backward pass that produces 25 pieces of gradient, cut into messages that
// go out one at a time. A message may leave once its last piece is ready and
// the message before it has arrived, and takes a fixed delay plus its bytes.
// data.json holds a recorded backward pass and the measured delay and speed.

import data from "./data.json" with { type: "json" };

export const MiB = 2 ** 20;
export const PIECES = data.pieces;
export const N = PIECES.length;
/** Tokens each process trained on in the recorded step. */
export const TOKENS = data.tokens;
export const DELAY = data.alpha_ms;
/** Bytes per millisecond. */
export const SPEED = data.GBps * 1e6;

/** Pieces after which a message leaves, 1 to N, ascending. N is always there. */
export type Cut = number[];

export interface State {
  cut: Cut;
  tokens: number;
  /** Factor on the fixed delay. */
  delay: number;
}

export interface Message {
  from: number;
  to: number;
  bytes: number;
  ready: number;
  start: number;
  end: number;
}

export interface Outcome {
  ready: number[];
  messages: Message[];
  /** End of the backward pass. */
  done: number;
  wait: number;
}

const bytes = (from: number, to: number): number => PIECES.slice(from, to).reduce((s, p) => s + p.bytes, 0);

/** Twice the tokens take a backward pass twice as long, and the bytes stay. */
const readyTimes = (tokens: number): number[] => PIECES.map((p) => (p.ready * tokens) / TOKENS);

export function run({ cut, tokens, delay }: State): Outcome {
  const ready = readyTimes(tokens);
  let from = 0;
  let free = 0;
  const messages = cut.map((to) => {
    const size = bytes(from, to);
    const start = Math.max(ready[to - 1], free);
    const m = { from, to, bytes: size, ready: ready[to - 1], start, end: start + delay * DELAY + size / SPEED };
    from = to;
    free = m.end;
    return m;
  });
  const done = ready[N - 1];
  return { ready, messages, done, wait: free - done };
}

/** The shortest wait any cut reaches, for each number of messages (index 1 to N). */
export function least(tokens: number, delay: number): number[] {
  const ready = readyTimes(tokens);
  // end[k][e]: earliest time by which the first e pieces have arrived in k messages.
  let end = [0, ...Array<number>(N).fill(Infinity)];
  const out = [Infinity];
  for (let k = 1; k <= N; k++) {
    const next = Array<number>(N + 1).fill(Infinity);
    for (let e = k; e <= N; e++) {
      for (let s = k - 1; s < e; s++) {
        next[e] = Math.min(next[e], Math.max(ready[e - 1], end[s]) + delay * DELAY + bytes(s, e) / SPEED);
      }
    }
    end = next;
    out.push(end[N] - ready[N - 1]);
  }
  return out;
}

/** PyTorch's rule: close a message once it holds its limit, 1 MiB for the first and 25 after it. */
export function pytorch(first = 1, limit = 25): Cut {
  const cut: Cut = [];
  let size = 0;
  PIECES.forEach((p, i) => {
    size += p.bytes;
    if (size >= (cut.length ? limit : first) * MiB || i === N - 1) {
      cut.push(i + 1);
      size = 0;
    }
  });
  return cut;
}

export const toggle = (cut: Cut, piece: number): Cut =>
  piece >= N ? cut : cut.includes(piece) ? cut.filter((c) => c !== piece) : [...cut, piece].sort((a, b) => a - b);

export const NAMED: Record<string, Cut> = {
  pytorch: pytorch(),
  all: [N],
  each: PIECES.map((_, i) => i + 1),
  shrinking: [10, 17, 21, 24, 25],
};
export const START: State = { cut: NAMED.pytorch, tokens: TOKENS, delay: 1 };

/** "shrinking tokens=64 delay=10": what a phrase in the text sets; the rest is as at the start. */
export function parse(text: string): State {
  const s: State = { ...START };
  for (const word of text.split(" ")) {
    const [key, value] = word.split("=");
    if (key in NAMED) s.cut = NAMED[key];
    else if (key === "tokens" || key === "delay") s[key] = Number(value);
    else throw new Error(`unknown state ${word}`);
  }
  return s;
}

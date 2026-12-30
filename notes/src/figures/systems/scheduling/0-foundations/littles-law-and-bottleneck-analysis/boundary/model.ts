// A simulation of the note's test server: clients that think, one CPU worker
// and a pool of I/O workers, each with a first-come first-served queue. Times
// are exponential, with the means measured on the real server.

export const THINK = 10.55; // ms
export const CPU = 2.14;
export const IO = 5.14;
export const FROM = 1000; // ms: start of the stretch that is drawn
export const SHOWN = 60;
export const MAX = 12;
const RUN = 60_000; // ms measured after FROM, for the averages

export type Kind = "think" | "cpu-wait" | "cpu" | "io-wait" | "io";
export type Pick = "all" | "server" | "stage" | "workers" | "cpu";
export const PICKS: Record<Pick, Kind[]> = {
  all: ["think", "cpu-wait", "cpu", "io-wait", "io"],
  server: ["cpu-wait", "cpu", "io-wait", "io"],
  stage: ["io-wait", "io"],
  workers: ["io"],
  cpu: ["cpu"],
};

export interface Piece { client: number; kind: Kind; from: number; to: number }
export interface Measured {
  count: number; // mean number inside, from the area
  rate: number; // arrivals per second
  time: number; // mean stay of those that left, ms
}
export interface Run { pieces: Piece[]; measured: Record<Pick, Measured> }

/** xorshift32, one stream per client, so adding a client leaves the others' times alone. */
function stream(seed: number): () => number {
  let x = (seed * 2654435761) >>> 0 || 1;
  const next = () => {
    x ^= x << 13;
    x >>>= 0;
    x ^= x >>> 17;
    x ^= x << 5;
    x >>>= 0;
    return x / 4294967296;
  };
  for (let i = 0; i < 20; i++) next();
  return next;
}

export function simulate(clients: number, workers: number, run = RUN): Run {
  const end = FROM + run;
  const pieces: Piece[] = [];
  const picks = Object.keys(PICKS) as Pick[];
  const acc = Object.fromEntries(picks.map((p) => [p, { area: 0, arrivals: 0, left: 0, stay: 0 }]));
  const rolls = Array.from({ length: clients }, (_, c) => stream(c + 1));
  const exp = (c: number, mean: number): number => -Math.log(1 - rolls[c]()) * mean;

  /** Adds one round of a client: the moments at which each part of it began and ended. */
  const record = (client: number, at: number[]) => {
    const kinds = PICKS.all;
    kinds.forEach((kind, k) => {
      if (at[k + 1] > at[k] && at[k + 1] > FROM && at[k] < FROM + SHOWN) pieces.push({ client, kind, from: at[k], to: at[k + 1] });
    });
    for (const p of picks) {
      const a = at[kinds.indexOf(PICKS[p][0])];
      const b = at[kinds.indexOf(PICKS[p].at(-1)!) + 1];
      acc[p].area += Math.max(0, Math.min(b, end) - Math.max(a, FROM));
      if (a >= FROM && a < end) acc[p].arrivals++;
      if (b >= FROM && b < end) {
        acc[p].left++;
        acc[p].stay += b - a;
      }
    }
  };

  // The CPU stage serves requests in the order they were sent, and passes them
  // on in that order, so taking the earliest sender next is exact.
  const starts = new Array<number>(clients).fill(0);
  const sends = starts.map((_, c) => exp(c, THINK));
  let cpuFree = 0;
  const ioFree = new Array<number>(workers).fill(0);
  for (;;) {
    let c = 0;
    for (let i = 1; i < clients; i++) if (sends[i] < sends[c]) c = i;
    if (sends[c] >= end) break;
    const cpuAt = Math.max(sends[c], cpuFree);
    cpuFree = cpuAt + exp(c, CPU);
    let w = 0;
    for (let i = 1; i < workers; i++) if (ioFree[i] < ioFree[w]) w = i;
    const ioAt = Math.max(cpuFree, ioFree[w]);
    const done = ioAt + exp(c, IO);
    ioFree[w] = done;
    record(c, [starts[c], sends[c], cpuAt, cpuFree, ioAt, done]);
    starts[c] = done;
    sends[c] = done + exp(c, THINK);
  }
  // Clients still thinking when the run ends are inside the outermost boundary.
  for (let c = 0; c < clients; c++) {
    acc.all.area += Math.max(0, end - Math.max(starts[c], FROM));
    if (starts[c] >= FROM && starts[c] < end) acc.all.arrivals++;
  }
  const measured = Object.fromEntries(
    picks.map((p) => [p, { count: acc[p].area / run, rate: (acc[p].arrivals / run) * 1000, time: acc[p].stay / acc[p].left }]),
  ) as Record<Pick, Measured>;
  return { pieces, measured };
}

export interface Step { from: number; to: number; heights: { kind: Kind; n: number }[] }

/** The number of clients in each picked part, between one change and the next. */
export function pile(pieces: Piece[], pick: Pick): Step[] {
  const mine = pieces.filter((p) => PICKS[pick].includes(p.kind));
  const cut = (t: number): number => Math.max(FROM, Math.min(FROM + SHOWN, t));
  const times = [...new Set([FROM, FROM + SHOWN, ...mine.flatMap((p) => [cut(p.from), cut(p.to)])])].sort((a, b) => a - b);
  // Work first, so that busy workers are the ground the waiting stands on.
  const order: Kind[] = ["io", "io-wait", "cpu", "cpu-wait", "think"];
  return times.slice(0, -1).map((from, i) => {
    const mid = (from + times[i + 1]) / 2;
    const heights = order.map((kind) => ({ kind, n: mine.filter((p) => p.kind === kind && p.from <= mid && p.to > mid).length })).filter((h) => h.n);
    return { from, to: times[i + 1], heights };
  });
}

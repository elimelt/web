// Requests to `n` servers, each sent by a balancer that compares `d` of them
// (Mitzenmacher's supermarket model with a periodically refreshed board).
//
// Requests arrive as a Poisson process of rate load * n. Every server takes one
// at a time, first come first served, for an exponential time of mean 1. The
// balancer draws d servers at random, with replacement as in the papers (d >= n
// means each of them once; 1.2 means two for a fifth of the requests, else one),
// and picks the lowest count it sees, ties at random.
//
//   board      every `age` time units it copies all queue lengths; 0 = always current
//   own        the board, plus what this balancer has sent since the last copy
//   net        the same, less what this balancer has had answered since
//   inflight   no board: this balancer's own requests that haven't finished
//   turn       no counts: each balancer goes round the servers from a random start
//
// With several balancers each request arrives at a random one of them.

export type Sees = "board" | "own" | "net" | "inflight" | "turn";

export interface Setting {
  n: number;
  load: number;
  d: number;
  age: number;
  sees?: Sees;
  balancers?: number;
  /** How long server 0 takes, as a share of what the others need. */
  quick?: number;
}

/** Mulberry32, a seeded generator of numbers in [0, 1). */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Watch {
  /** Called whenever a server's number of requests changes. */
  change?: (time: number, server: number, count: number) => void;
  /** Called when a request leaves, with the time it spent and its number. */
  done?: (time: number, spent: number, request: number) => void;
  board?: (time: number, counts: ArrayLike<number>) => void;
}

/** Runs until `stop(time, requests so far)` says so. */
export function simulate(s: Setting, seed: number, stop: (time: number, sent: number) => boolean, watch: Watch = {}): void {
  const { n, load, d, age, sees = "board", balancers = 1, quick = 1 } = s;
  const rnd = random(seed);
  const expo = () => -Math.log(1 - rnd());
  const pick = (k: number) => Math.floor(rnd() * k);

  const queues: { from: number; at: number[]; by: number[]; no: number[] }[] = Array.from({ length: n }, () => ({ from: 0, at: [], by: [], no: [] }));
  const count = new Int32Array(n);
  const board = new Int32Array(n);
  const own = Array.from({ length: sees === "board" ? 0 : balancers }, () => new Int32Array(n));

  const turn = sees === "turn" ? Array.from({ length: balancers }, () => pick(n)) : [];
  const work = (server: number) => (server ? expo() : expo() * quick);

  // Finish times, as a binary heap of the busy servers.
  const heap: number[] = [];
  const finish = new Float64Array(n);
  const push = (server: number) => {
    let i = heap.length;
    heap.push(server);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (finish[heap[up]] <= finish[server]) break;
      heap[i] = heap[up];
      i = up;
    }
    heap[i] = server;
  };
  const pop = (): number => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && finish[heap[c + 1]] < finish[heap[c]]) c++;
        if (finish[heap[c]] >= finish[last]) break;
        heap[i] = heap[c];
        i = c;
      }
      heap[i] = last;
    }
    return top;
  };

  let next = expo() / (load * n);
  let copy = age > 0 && sees !== "inflight" && sees !== "turn" ? age : Infinity;
  const live = age === 0 && sees === "board";
  let sent = 0;
  for (;;) {
    const leave = heap.length ? finish[heap[0]] : Infinity;
    const time = Math.min(next, leave, copy);
    if (stop(time, sent)) return;
    if (time === copy) {
      board.set(count);
      if (sees !== "board") for (const o of own) o.fill(0);
      watch.board?.(time, board);
      copy += age;
    } else if (time === leave) {
      const server = pop();
      const q = queues[server];
      const i = q.from++;
      count[server]--;
      if (sees === "inflight" || sees === "net") own[q.by[i]][server]--;
      watch.change?.(time, server, count[server]);
      watch.done?.(time, time - q.at[i], q.no[i]);
      if (q.from > 512) {
        for (const list of [q.at, q.by, q.no]) list.splice(0, q.from);
        q.from = 0;
      }
      if (count[server]) {
        finish[server] = time + work(server);
        push(server);
      }
    } else {
      const by = balancers > 1 ? pick(balancers) : 0;
      const mine = own[by];
      const seen = (i: number) => (live ? count[i] : sees === "board" ? board[i] : sees === "inflight" ? mine[i] : board[i] + mine[i]);
      const all = d >= n;
      const looks = all ? n : d % 1 ? Math.floor(d) + (rnd() < d % 1 ? 1 : 0) : d;
      let best = sees === "turn" ? (turn[by] = (turn[by] + 1) % n) : all ? 0 : pick(n);
      let low = looks > 1 ? seen(best) : 0;
      let ties = 1;
      for (let k = 1; k < looks; k++) {
        const i = all ? k : pick(n);
        const v = seen(i);
        if (v < low) {
          best = i;
          low = v;
          ties = 1;
        } else if (v === low && rnd() * ++ties < 1) best = i;
      }
      const q = queues[best];
      q.at.push(time);
      q.by.push(by);
      q.no.push(sent++);
      count[best]++;
      if (mine) mine[best]++;
      watch.change?.(time, best, count[best]);
      if (count[best] === 1) {
        finish[best] = time + work(best);
        push(best);
      }
      next = time + expo() / (load * n);
    }
  }
}

/** Mean time from arrival to finish, over `jobs` requests after a tenth as many to warm up. */
export function meanTime(s: Setting, jobs: number, seed: number): number {
  const warm = jobs / 10;
  let done = 0;
  let sum = 0;
  simulate(s, seed, () => done >= jobs, {
    done(_time, spent, no) {
      if (no < warm) return;
      done++;
      sum += spent;
    },
  });
  return sum / done;
}

/** Mean time with an always current board as n grows (Mitzenmacher 2001). */
export function freshLimit(load: number, d: number): number {
  if (d === 1) return 1 / (1 - load);
  let sum = 0;
  for (let i = 1; i < 60; i++) sum += load ** ((d ** i - 1) / (d - 1));
  return sum / load;
}

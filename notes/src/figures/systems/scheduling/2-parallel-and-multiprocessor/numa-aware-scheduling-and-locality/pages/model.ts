// Eight threads, four on each of two nodes, read one array of 16 blocks. Every
// thread reads its own two blocks, or all of them. A block is on one node, and
// its reads go through that node's memory controller, and through the link when
// the reader is on the other node. A thread waits for memory half its time, and
// a remote miss takes 1.8 times a local one, so remote reads slow it even when
// nothing is full. Speeds are max-min fair: all threads speed up together until
// something is full, and the threads that use it stop there.

import { slowdown } from "../lost/model.ts";

export const THREADS = 8;
export const BLOCKS = 16;
/** GB/s: what a thread reads from local memory with nothing in its way, unless the reader sets another. */
export const WANT = 15;
/** Each controller, and the link in each direction. Pond's two-socket Xeon (section 6.1). */
export const CONTROLLER = 80;
export const LINK = 30;

export type Reads = "own" | "all";
export interface Result {
  /** GB/s of each thread. */
  speed: number[];
  /** GB/s through controller 0 and 1. */
  memory: [number, number];
  /** GB/s over the link towards node 0's and node 1's threads. */
  link: [number, number];
  total: number;
  /** Share of all reads that come from the other node. */
  remote: number;
}

export const nodeOf = (thread: number): number => (thread < THREADS / 2 ? 0 : 1);
export const ownerOf = (block: number): number => Math.floor((block * THREADS) / BLOCKS);

/** Share of thread i's reads that go to node 1. */
const onNode1 = (home: number[], reads: Reads, i: number): number => {
  const mine = home.filter((_, b) => reads === "all" || ownerOf(b) === i);
  return mine.reduce((s, n) => s + n, 0) / mine.length;
};

export function flow(home: number[], reads: Reads, want = WANT): Result {
  const caps = [CONTROLLER, CONTROLLER, LINK, LINK];
  // use[i][k]: how much of part k a GB/s of thread i takes.
  const use = Array.from({ length: THREADS }, (_, i) => {
    const q = onNode1(home, reads, i);
    return nodeOf(i) === 0 ? [1 - q, q, q, 0] : [1 - q, q, 0, 1 - q];
  });
  /** Fastest a thread can go with this share of its misses remote. */
  const limit = use.map((u) => want / slowdown(0.5 * (u[2] + u[3]), 1.8));
  const speed = new Array<number>(THREADS).fill(0);
  let open = speed.map((_, i) => i);
  while (open.length) {
    // The common speed at which the next part fills up.
    let level = Math.min(...open.map((i) => limit[i]));
    let full: number[] = [];
    caps.forEach((cap, k) => {
      const rate = open.reduce((s, i) => s + use[i][k], 0);
      if (rate < 1e-12) return;
      const taken = speed.reduce((s, v, i) => s + (open.includes(i) ? 0 : v * use[i][k]), 0);
      const at = (cap - taken) / rate;
      if (at < level - 1e-9) [level, full] = [at, [k]];
      else if (at < level + 1e-9) full.push(k);
    });
    for (const i of open) speed[i] = level;
    open = open.filter((i) => limit[i] > level + 1e-9 && !full.some((k) => use[i][k] > 0));
  }
  const load = caps.map((_, k) => speed.reduce((s, v, i) => s + v * use[i][k], 0));
  const total = speed.reduce((a, b) => a + b, 0);
  return { speed, memory: [load[0], load[1]], link: [load[2], load[3]], total, remote: (load[2] + load[3]) / total };
}

export const PLACES: Record<string, number[]> = {
  one: Array(BLOCKS).fill(0),
  own: Array.from({ length: BLOCKS }, (_, b) => nodeOf(ownerOf(b))),
  turns: Array.from({ length: BLOCKS }, (_, b) => b % 2),
};

// A small core runs a few turns of a loop. It takes in `width` instructions a
// cycle, in order, while fewer than `window` are inside; starts up to `width`
// a cycle, oldest first, under one of three rules; and lets the oldest leave,
// `width` a cycle, once they are done. A load that misses takes 10 cycles, all
// else one. Branches are guessed right.

export type Rule = "listing" | "names" | "values";
export type Reason = "value" | "name" | "line" | "window" | "none";

export interface Op {
  text: string;
  writes: number; // 0: no register
  reads: number[];
  cycles: number;
}
export interface Core {
  rule: Rule;
  width: number;
  window: number;
}
/** One instruction's life, in cycles, and what it was waiting for last. */
export interface Life {
  enter: number;
  start: number;
  ready: number;
  leave: number;
  why: Reason;
  from: number; // the instruction it waited for, or -1
}

export const MISS = 10;
export const TURNS = 4;

const op = (text: string, writes: number, reads: number[], cycles = 1): Op => ({ text, writes, reads, cycles });
export const LOOPS = {
  records: [op("ld x1, 0(x2)", 1, [2], MISS), op("addi x2, x2, 64", 2, [2]), op("add x3, x1, x3", 3, [1, 3]), op("bne x2, x4, loop", 0, [2, 4])],
  list: [op("ld x2, 0(x2)", 2, [2], MISS), op("addi x3, x3, 1", 3, [3]), op("bnez x2, loop", 0, [2])],
  lists: [op("ld x2, 0(x2)", 2, [2], MISS), op("ld x5, 0(x5)", 5, [5], MISS), op("addi x3, x3, 2", 3, [3]), op("bnez x2, loop", 0, [2])],
};
export type Loop = keyof typeof LOOPS;

export const program = (loop: Loop): Op[] => Array.from({ length: TURNS }, () => LOOPS[loop]).flat();

export function run(prog: Op[], { rule, width, window }: Core): { cycles: number; lives: Life[] } {
  const lives: Life[] = prog.map(() => ({ enter: Infinity, start: Infinity, ready: Infinity, leave: Infinity, why: "none", from: -1 }));
  // Whose value each instruction reads, and who else holds the place it writes.
  const makers = prog.map((p, j) => p.reads.map((r) => prog.findLastIndex((o, i) => i < j && r > 0 && o.writes === r)).filter((i) => i >= 0));
  const readers = prog.map((p, j) => (p.writes ? prog.flatMap((o, i) => (i < j && o.reads.includes(p.writes) ? [i] : [])) : []));
  const writers = prog.map((p, j) => (p.writes ? prog.flatMap((o, i) => (i < j && o.writes === p.writes ? [i] : [])) : []));

  /** What still holds instruction j back in this cycle. */
  const held = (j: number, now: number): [Reason, number] | null => {
    const late = makers[j].filter((i) => lives[i].ready > now).sort((a, b) => lives[b].ready - lives[a].ready);
    if (late.length) return ["value", late[0]];
    if (rule === "names") {
      const w = writers[j].findLast((i) => lives[i].ready > now) ?? readers[j].findLast((i) => lives[i].start > now);
      if (w !== undefined) return ["name", w];
    }
    if (rule === "listing" && j && lives[j - 1].start > now) return ["line", j - 1];
    return null;
  };

  let first = 0; // the oldest inside
  let next = 0; // the next to come in
  let now = 0;
  for (; first < prog.length; now++) {
    for (let k = 0; k < width && first < next && lives[first].ready <= now; k++) lives[first++].leave = now;
    let slots = width;
    for (let j = first; j < next; j++) {
      const it = lives[j];
      if (it.start <= now || it.enter >= now) continue;
      const by = held(j, now);
      if (by) [it.why, it.from] = by;
      else if (slots) {
        it.start = now;
        it.ready = now + prog[j].cycles;
        slots--;
      } else if (rule === "listing") [it.why, it.from] = ["line", j - 1];
      // Out of slots otherwise: what it waited for before that stays the reason.
    }
    for (let k = 0; k < width && next < prog.length; k++) {
      if (next - first >= window) {
        [lives[next].why, lives[next].from] = ["window", first];
        break;
      }
      const it = lives[next++];
      it.enter = now;
      if (it.why === "window") it.from = next - 1 - window; // whose place it took
    }
  }
  return { cycles: now, lives };
}

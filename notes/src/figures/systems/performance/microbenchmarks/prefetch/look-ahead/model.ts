// A small model of the gather loop on an out-of-order core, to see which
// instructions wait where. Each instruction gets its times straight away, in
// program order: when it comes in, when it starts, when it is done and when it
// leaves. prefetch-experiments/window_sim.py steps the same loop cycle by
// cycle, and the test compares the two.

/** Where the numbers come from is in the note's last fold. */
export const CORE = {
  reorder: 512,
  scheduler: 98,
  registers: 248,
  misses: 16,
  missNs: 151.6,
  ghz: 2.96,
};
export type Core = typeof CORE;

export interface Loop {
  /** Rounds of mix() per element. */
  work: number;
  /** Elements that the prefetch looks ahead; 0 is a loop without one. */
  ahead: number;
  /** The rounds start from the loop counter instead of the loaded value. */
  counter?: boolean;
}

type Kind = "alu" | "mul" | "hit" | "miss" | "prefetch" | "free";
interface Op {
  kind: Kind;
  needs: number[];
  element: number;
  /** The element whose line it asks for. */
  line: number;
}

/** The instructions of `elements` turns, as GCC 13.3 -O2 compiles them. */
export function unroll({ work, ahead, counter }: Loop, elements: number): Op[] {
  const ops: Op[] = [];
  let index = -1;
  let sum = -1;
  for (let e = 0; e < elements; e++) {
    const add = (kind: Kind, needs: number[] = [], line = -1) => ops.push({ kind, needs: needs.filter((n) => n >= 0), element: e, line }) - 1;
    if (ahead) add("prefetch", [add("hit", [index])], e + ahead);
    const loaded = add("miss", [add("hit", [index])], e);
    add("alu");
    add("free");
    let x = counter && work ? add("alu") : loaded;
    let round = -1;
    for (let r = 0; r < work; r++) {
      add("free"); // a copy between registers
      round = add("alu", [round]);
      x = add("alu", [x, add("alu", [x])]);
      x = add("mul", [x]);
      add("alu", [round]);
      add("free");
    }
    if (counter && work) x = add("alu", [x, loaded]);
    index = add("alu", [index]);
    sum = add("alu", [x, sum]);
    add("alu", [index]);
    add("free");
  }
  return ops;
}

const WIDTH = { in: 6, out: 8, alu: 5, mul: 1, load: 3 };

/** The first cycle from `at` on with room left, and takes a place in it. */
function slot(used: Map<number, number>, width: number, at: number): number {
  while ((used.get(at) ?? 0) >= width) at++;
  used.set(at, (used.get(at) ?? 0) + 1);
  return at;
}

/** Places that are given back at known times; freeAt() says from when one is free. */
class Places {
  private ends: number[] = []; // sorted
  private size: number;
  constructor(size: number) {
    this.size = size;
  }
  freeAt(at: number): number {
    let gone = 0;
    while (gone < this.ends.length && this.ends[gone] <= at) gone++;
    this.ends.splice(0, gone);
    return this.ends.length < this.size ? at : this.ends[this.ends.length - this.size];
  }
  hold(until: number) {
    let i = this.ends.length;
    while (i && this.ends[i - 1] > until) i--;
    this.ends.splice(i, 0, until);
  }
}

export interface Run {
  ops: Op[];
  enters: number[];
  starts: number[];
  asked: Map<number, number>;
  arrives: Map<number, number>;
  byPrefetch: Set<number>;
  done: number[];
}

const waits = (k: Kind) => k === "alu" || k === "mul";
const writes = (k: Kind) => k !== "free" && k !== "prefetch";

export function run(loop: Loop, elements: number, core: Core = CORE): Run {
  const ops = unroll(loop, elements);
  const miss = Math.round(core.missNs * core.ghz);
  const enters: number[] = [];
  const starts: number[] = [];
  const done: number[] = [];
  const leaves: number[] = [];
  const asked = new Map<number, number>();
  const arrives = new Map<number, number>();
  const byPrefetch = new Set<number>();
  const used = { in: new Map(), out: new Map(), alu: new Map(), mul: new Map(), load: new Map() } as Record<string, Map<number, number>>;
  const scheduler = new Places(core.scheduler);
  const buffers = new Places(core.misses);
  const writers: number[] = [];

  ops.forEach((op, i) => {
    let at = i ? enters[i - 1] : 0;
    if (i >= core.reorder) at = Math.max(at, leaves[i - core.reorder]);
    if (writes(op.kind)) {
      if (writers.length >= core.registers) at = Math.max(at, leaves[writers[writers.length - core.registers]]);
      writers.push(i);
    }
    if (waits(op.kind)) at = scheduler.freeAt(at);
    enters[i] = at = slot(used.in, WIDTH.in, at);

    let ready = at + 1;
    for (const n of op.needs) ready = Math.max(ready, done[n]);
    if (op.kind === "free") {
      starts[i] = at;
      done[i] = at + 1;
    } else if (waits(op.kind)) {
      let s = slot(used.alu, WIDTH.alu, ready);
      if (op.kind === "mul") s = slot(used.mul, WIDTH.mul, s);
      starts[i] = s;
      done[i] = s + (op.kind === "mul" ? 3 : 1);
      scheduler.hold(s);
    } else {
      let s = slot(used.load, WIDTH.load, ready);
      done[i] = s + (op.kind === "prefetch" ? 1 : 5);
      if (op.kind !== "hit") {
        if (!asked.has(op.line)) {
          s = buffers.freeAt(s);
          asked.set(op.line, s);
          arrives.set(op.line, s + miss);
          buffers.hold(s + miss);
          if (op.kind === "prefetch") byPrefetch.add(op.line);
        }
        done[i] = op.kind === "prefetch" ? s + 1 : Math.max(s, arrives.get(op.line)!) + 5;
      }
      starts[i] = s;
    }
    leaves[i] = slot(used.out, WIDTH.out, Math.max(done[i], i ? leaves[i - 1] : 0));
  });
  return { ops, enters, starts, asked, arrives, byPrefetch, done };
}

/** ns per element, once the loop runs steadily. */
export function nsPerElement(loop: Loop, core: Core = CORE, elements = 300): number {
  const r = run(loop, elements, core);
  const loads: number[] = [];
  r.ops.forEach((op, i) => {
    if (op.kind === "miss") loads.push(r.done[i]);
  });
  const skip = elements / 3;
  return (loads[elements - 1] - loads[skip]) / (elements - 1 - skip) / core.ghz;
}

export type Line = "here" | "loop" | "prefetch" | "none";
export interface Moment {
  /** Taken places of the scheduler, in program order: how many instructions of which element. */
  places: [element: number, instructions: number][];
  /** For element 0, the oldest that isn't finished, and those after it: where its line is. */
  lines: Line[];
  underWay: number;
}

/** The core at the end of the longest pause between two arrivals, halfway through a run. */
export function moment(loop: Loop, show = 40, core: Core = CORE): Moment {
  const from = 70;
  const r = run(loop, from + 20 + show + loop.ahead, core);
  const pause = (e: number) => r.arrives.get(e)! - r.arrives.get(e - 1)!;
  let next = from;
  for (let e = from; e < from + 17; e++) if (pause(e) > pause(next)) next = e;
  const t = r.arrives.get(next)! - 1;

  const count = new Map<number, number>();
  r.ops.forEach((op, i) => {
    if (waits(op.kind) && r.enters[i] <= t && r.starts[i] > t) count.set(op.element, (count.get(op.element) ?? 0) + 1);
  });
  const oldest = Math.min(next, ...count.keys());
  const lines = Array.from({ length: show }, (_, k): Line => {
    const e = oldest + k;
    if (!r.asked.has(e) || r.asked.get(e)! > t) return "none";
    if (r.arrives.get(e)! <= t) return "here";
    return r.byPrefetch.has(e) ? "prefetch" : "loop";
  });
  return {
    places: [...count].map(([e, n]): [number, number] => [e - oldest, n]).sort((a, b) => a[0] - b[0]),
    lines,
    underWay: [...r.asked].filter(([e, at]) => at <= t && r.arrives.get(e)! > t).length,
  };
}

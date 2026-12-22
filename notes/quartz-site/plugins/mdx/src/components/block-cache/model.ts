// A GPU block cache replaying a recorded retrieval trace. No DOM access, so
// the build, the browser and the tests run the same code.
//
// Step t retrieves the blocks R_t, and every block of R_t must be resident
// while the step attends over them, so a miss evicts only a block outside
// R_t. Blocks of a step are processed in increasing id. Eviction policies:
//
// - infllm: the decayed attention score of the InfLLM paper and code,
//   s_b <- d s_b + a_b after every step (d = 0.1, a_b the attention block b
//   received in the step, 0 if not retrieved); evict the lowest score. A
//   block starts from 0 when loaded. Ties: least recently used, then oldest.
// - lru: least recently used (last step it was retrieved). Ties: oldest load.
// - fifo: oldest load.
// - belady: the block whose next retrieval is farthest in the future (never
//   counts as infinitely far), Belady's offline rule. Ties: lowest block id.

export const DECAY = 0.1;

export interface Step {
  blocks: number[];
  /** Attention share of each retrieved block, aligned with blocks. */
  attn: number[];
}

export interface Trace {
  blocks: number;
  steps: Step[];
}

export interface Resident {
  block: number;
  loadedAt: number;
  lastUsed: number;
  score: number;
}

export interface Run {
  capacity: number;
  /** Slots in a fixed order, so a display can keep each block in place. */
  slots: (Resident | null)[];
  t: number;
  /** Index into steps[t].blocks of the next block to process. */
  i: number;
  loads: number;
  misses: number;
  /** misses per step so far. */
  stepMisses: number[];
  /** hit or miss for each processed (step, block). */
  outcomes: { t: number; block: number; hit: boolean; evicted: number | null }[];
  /** Set when a miss needs a victim: the block to load and the blocks that may go. */
  pending: { block: number; candidates: number[] } | null;
  done: boolean;
}

export type Policy = "infllm" | "lru" | "fifo" | "belady";
export const POLICIES: Policy[] = ["infllm", "lru", "fifo", "belady"];

export function start(capacity: number): Run {
  return { capacity, slots: new Array(capacity).fill(null), t: 0, i: 0, loads: 0, misses: 0, stepMisses: [], outcomes: [], pending: null, done: false };
}

const clone = (r: Run): Run => ({
  ...r,
  slots: r.slots.map((s) => (s ? { ...s } : null)),
  stepMisses: [...r.stepMisses],
  outcomes: [...r.outcomes],
  pending: r.pending ? { ...r.pending, candidates: [...r.pending.candidates] } : null,
});

function endStep(r: Run, step: Step): void {
  for (const s of r.slots) {
    if (!s) continue;
    const k = step.blocks.indexOf(s.block);
    s.score = DECAY * s.score + (k >= 0 ? step.attn[k] : 0);
  }
  r.t += 1;
  r.i = 0;
}

/** Processes blocks until a victim is needed or the trace ends. */
export function advance(run: Run, trace: Trace): Run {
  const r = clone(run);
  while (!r.pending && r.t < trace.steps.length) {
    const step = trace.steps[r.t];
    if (r.stepMisses.length <= r.t) r.stepMisses.push(0);
    if (r.i >= step.blocks.length) {
      endStep(r, step);
      continue;
    }
    const b = step.blocks[r.i];
    const here = r.slots.find((s) => s?.block === b);
    if (here) {
      here.lastUsed = r.t;
      r.outcomes.push({ t: r.t, block: b, hit: true, evicted: null });
      r.i += 1;
      continue;
    }
    const free = r.slots.indexOf(null);
    if (free >= 0) {
      r.slots[free] = { block: b, loadedAt: r.loads++, lastUsed: r.t, score: 0 };
      r.misses += 1;
      r.stepMisses[r.t] += 1;
      r.outcomes.push({ t: r.t, block: b, hit: false, evicted: null });
      r.i += 1;
      continue;
    }
    const candidates = r.slots.filter((s): s is Resident => !!s && !step.blocks.includes(s.block)).map((s) => s.block);
    if (!candidates.length) throw new Error(`step ${r.t} retrieves more blocks than the cache holds`);
    r.pending = { block: b, candidates };
  }
  r.done = !r.pending && r.t >= trace.steps.length;
  return r;
}

/** Resolves a pending miss by evicting `victim`, then advances. */
export function evict(run: Run, trace: Trace, victim: number): Run {
  if (!run.pending || !run.pending.candidates.includes(victim)) throw new Error(`cannot evict ${victim} now`);
  const r = clone(run);
  const slot = r.slots.findIndex((s) => s?.block === victim);
  const b = r.pending!.block;
  r.slots[slot] = { block: b, loadedAt: r.loads++, lastUsed: r.t, score: 0 };
  r.misses += 1;
  r.stepMisses[r.t] += 1;
  r.outcomes.push({ t: r.t, block: b, hit: false, evicted: victim });
  r.pending = null;
  r.i += 1;
  return advance(r, trace);
}

const nextUse = (trace: Trace, block: number, after: number): number => {
  for (let u = after + 1; u < trace.steps.length; u++) if (trace.steps[u].blocks.includes(block)) return u;
  return Infinity;
};

/** The block a policy evicts for the run's pending miss. */
export function choose(policy: Policy, run: Run, trace: Trace): number {
  const cands = run.pending!.candidates.map((b) => run.slots.find((s) => s?.block === b)!);
  const by = (key: (s: Resident) => number[]) =>
    cands.reduce((best, s) => {
      const a = key(s);
      const k = key(best);
      for (let j = 0; j < a.length; j++) if (a[j] !== k[j]) return a[j] < k[j] ? s : best;
      return best;
    }).block;
  switch (policy) {
    case "infllm":
      return by((s) => [s.score, s.lastUsed, s.loadedAt]);
    case "lru":
      return by((s) => [s.lastUsed, s.loadedAt]);
    case "fifo":
      return by((s) => [s.loadedAt]);
    case "belady":
      return by((s) => [-nextUse(trace, s.block, run.t), s.block]);
  }
}

/** A whole run under one policy. */
export function replay(policy: Policy, trace: Trace, capacity: number): Run {
  let r = advance(start(capacity), trace);
  while (r.pending) r = evict(r, trace, choose(policy, r, trace));
  return r;
}

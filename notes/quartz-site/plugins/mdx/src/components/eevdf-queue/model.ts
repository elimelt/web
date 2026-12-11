// EEVDF on one CPU, following the pick, placement and preemption rules of
// kernel/sched/fair.c in Linux 6.18 with its default features (PLACE_LAG,
// PLACE_DEADLINE_INITIAL, RUN_TO_PARITY, PREEMPT_SHORT, DELAY_DEQUEUE,
// DELAY_ZERO; HRTICK off, so the running task is only checked at the tick,
// at wakeups and when it blocks). One runqueue, no cgroups, no wakeup or
// context-switch overhead. Times are microseconds; virtual times are in the
// same unit, scaled by 1024 / weight as calc_delta_fair() does.

export const WEIGHTS = [
  88761, 71755, 56483, 46273, 36291, 29154, 23254, 18705, 14949, 11916,
  9548, 7620, 6100, 4904, 3906, 3121, 2501, 1991, 1586, 1277,
  1024, 820, 655, 526, 423, 335, 272, 215, 172, 137,
  110, 87, 70, 56, 45, 36, 29, 23, 18, 15,
];
export const TICK = 4000; // HZ=250
export const BASE_SLICE = 2100; // 0.7 ms * (1 + log2(min(ncpus, 8))) with 4 CPUs

export interface TaskSpec {
  name: string;
  nice: number;
  /** Requested slice in µs; 0 means the default base slice. */
  slice: number;
  kind: "hog" | "periodic";
  /** Release times of a periodic task's activations. */
  wakes?: number[];
  /** CPU time each activation needs, µs. */
  work?: number;
}

interface Ent {
  i: number;
  w: number;
  slice: number;
  kind: "hog" | "periodic";
  wakes: number[];
  work: number;
  v: number;
  deadline: number;
  vlag: number;
  vprot: number;
  onRq: boolean;
  delayed: boolean;
  seq: number;
  remaining: number;
  nextAct: number;
  pending: number | null;
  lat: number[];
  latAt: number[];
}

export interface EntSnap {
  v: number;
  deadline: number;
  onRq: boolean;
  delayed: boolean;
}
export interface Snap {
  t: number;
  V: number;
  curr: number | null;
  e: EntSnap[];
}
export type WakeReason = "picked" | "ineligible" | "protected" | "curr-earlier" | "other-earlier" | "idle";
/** The scheduler's view at one wakeup, after the woken task is placed. */
export interface WakeRec {
  t: number;
  task: number;
  V: number;
  curr: number | null;
  /** Running task's protected virtual time (vprot), if any. */
  vprot: number | null;
  e: (EntSnap & { eligible: boolean })[];
  reason: WakeReason;
}
export interface Result {
  runs: [number, number, number][];
  /** Wakeup latency of each activation, per task. */
  lat: number[][];
  /** Release time of each latency sample. */
  latAt: number[][];
  snaps: Snap[];
  wakes: WakeRec[];
  cpu: number[];
}

const vd = (x: Ent, d: number) => (d * 1024) / x.w;

export function simulate(specs: TaskSpec[], horizon: number, tick0 = 0, keepSnaps = true): Result {
  const ents: Ent[] = specs.map((s, i) => ({
    i, w: WEIGHTS[s.nice + 20], slice: s.slice || BASE_SLICE, kind: s.kind,
    wakes: s.wakes ? [...s.wakes] : [], work: s.work ?? 0,
    v: 0, deadline: 0, vlag: 0, vprot: 0, onRq: false, delayed: false, seq: 0,
    remaining: 0, nextAct: 0, pending: null, lat: [], latAt: [],
  }));
  let tree: Ent[] = [];
  let curr: Ent | null = null;
  let need = false;
  let t = 0, tlast = 0, base = 0, seqc = 0;
  const runs: [number, number, number][] = [];
  const snaps: Snap[] = [];
  const wakeRecs: WakeRec[] = [];
  const cpu = ents.map(() => 0);

  const members = (): Ent[] => (curr && curr.onRq ? [...tree, curr] : tree);
  const sums = (): [number, number] => {
    let avg = 0, load = 0;
    for (const x of members()) { avg += (x.v - base) * x.w; load += x.w; }
    return [avg, load];
  };
  const V = (): number => { const [a, l] = sums(); return base + (l ? a / l : 0); };
  const eligible = (v: number): boolean => { const [a, l] = sums(); return a >= (v - base) * l; };
  const updMin = () => {
    const m = members();
    if (m.length) base = Math.max(base, Math.min(...m.map((x) => x.v)));
  };
  const insert = (x: Ent) => { x.seq = ++seqc; tree.push(x); };
  const remove = (x: Ent) => { tree = tree.filter((y) => y !== x); };
  const ordered = (): Ent[] => [...tree].sort((a, b) => a.deadline - b.deadline || a.seq - b.seq);
  const minSliceTree = (): number => tree.reduce((m, x) => Math.min(m, x.slice), Infinity);

  function updateCurr() {
    const d = t - tlast;
    tlast = t;
    const c = curr;
    if (!c || d <= 0) return;
    const last = runs[runs.length - 1];
    if (last && last[0] === c.i && last[2] === t - d) last[2] = t;
    else runs.push([c.i, t - d, t]);
    cpu[c.i] += d;
    c.v += vd(c, d);
    if (c.kind === "periodic") c.remaining -= d;
    let resched = false;
    if (c.v >= c.deadline) { c.deadline = c.v + vd(c, c.slice); resched = true; }
    updMin();
    if (members().length === 1) return;
    if (resched || !(c.vprot - c.v > 0)) need = true;
  }
  function updateLag(x: Ent) {
    // 6.18.y stable: limit = largest slice on the queue + one tick.
    let ms = x.slice;
    for (const m of members()) ms = Math.max(ms, m.slice);
    const lim = vd(x, ms + TICK);
    x.vlag = Math.max(-lim, Math.min(lim, V() - x.v));
  }
  function place(x: Ent, initial: boolean) {
    const v0 = V();
    let lag = 0;
    if (members().length && x.vlag) {
      const load = members().reduce((s, m) => s + m.w, 0);
      lag = (x.vlag * (load + x.w)) / load;
    }
    x.v = v0 - lag;
    let vs = vd(x, x.slice);
    if (initial) vs /= 2;
    x.deadline = x.v + vs;
  }
  function pick(protect: boolean): Ent | null {
    const n = members().length;
    if (n === 0) return null;
    if (n === 1) return curr && curr.onRq ? curr : ordered()[0];
    let c = curr;
    if (c && (!c.onRq || !eligible(c.v))) c = null;
    if (c && protect && c.vprot - c.v > 0) return c;
    let best: Ent | null = null;
    for (const x of ordered()) if (eligible(x.v)) { best = x; break; }
    if (!best || (c && c.deadline < best.deadline)) best = c;
    return best;
  }
  function setNext(x: Ent) {
    remove(x);
    const s = Math.min(minSliceTree(), x.slice);
    x.vprot = x.deadline;
    if (s !== x.slice) x.vprot = Math.min(x.vprot, x.v + vd(x, s));
    curr = x;
    if (x.pending !== null) { x.lat.push(t - x.pending); x.latAt.push(x.pending); x.pending = null; }
  }
  function schedule() {
    for (;;) {
      const x = pick(true);
      if (!x) { curr = null; need = false; return; }
      if (x.delayed) {
        updateLag(x);
        remove(x);
        x.onRq = false;
        x.delayed = false;
        if (x.vlag > 0) x.vlag = 0;
        updMin();
        continue;
      }
      if (x === curr) { need = false; return; }
      if (curr && curr.onRq) insert(curr);
      curr = null;
      setNext(x);
      need = false;
      return;
    }
  }
  function wake(x: Ent, release: number) {
    updateCurr();
    x.remaining = x.work;
    x.pending = release;
    if (x.delayed) {
      updateLag(x);
      if (x.vlag > 0) { remove(x); x.vlag = 0; place(x, false); insert(x); }
      x.delayed = false;
    } else {
      place(x, false);
      x.onRq = true;
      insert(x);
    }
    updMin();
    const c = curr;
    const rec = (reason: WakeReason) => {
      if (!keepSnaps) return;
      const live = (y: Ent) => y.onRq || y === c;
      wakeRecs.push({
        t, task: x.i, V: V(), curr: c ? c.i : null, vprot: c ? c.vprot : null, reason,
        e: ents.map((y) => ({ v: y.v, deadline: y.deadline, onRq: live(y), delayed: y.delayed, eligible: live(y) && eligible(y.v) })),
      });
    };
    if (!c) { rec("idle"); schedule(); return; }
    // A resched already pending (the running task's slice or protection ran
    // out in the update_curr() above): the wakeup check is skipped and the
    // following schedule() picks with protection, which no longer holds.
    if (need) { classify(c, pick(true), false); return; }
    updateCurr();
    const short = x.slice < c.slice;
    const best = pick(!short);
    classify(c, best, !short);
    if (best === x) {
      if (short && c.vprot - c.v > 0) c.vprot = c.v;
      need = true;
      return;
    }
    if (short) {
      const ms = Math.min(c.slice, minSliceTree());
      c.vprot = Math.min(c.vprot, c.v + vd(c, ms));
    }
    function classify(c: Ent, best: Ent | null, protect: boolean) {
      if (best === x) rec("picked");
      else if (!eligible(x.v)) rec("ineligible");
      else if (best === c && protect && c.vprot - c.v > 0 && eligible(c.v)) rec("protected");
      else if (best === c) rec("curr-earlier");
      else rec("other-earlier");
    }
  }
  function sleep() {
    updateCurr();
    const c = curr as Ent;
    if (!eligible(c.v)) { c.delayed = true; insert(c); }
    else { updateLag(c); c.onRq = false; }
    curr = null;
    updMin();
    schedule();
  }
  function snap() {
    if (!keepSnaps) return;
    snaps.push({ t, V: V(), curr: curr ? curr.i : null, e: ents.map((x) => ({ v: x.v, deadline: x.deadline, onRq: x.onRq, delayed: x.delayed })) });
  }

  for (const x of ents) {
    if (x.kind !== "hog") continue;
    place(x, true);
    x.onRq = true;
    insert(x);
    if (!curr) schedule();
  }
  if (!curr) schedule();
  snap();
  let nt = tick0 > 0 ? tick0 : TICK;
  for (;;) {
    let tc = Infinity;
    const c = curr as Ent | null;
    if (c && c.kind === "periodic") tc = tlast + c.remaining;
    let tw = Infinity;
    let wx: Ent | null = null;
    for (const x of ents) {
      if (x.kind !== "periodic" || x.nextAct >= x.wakes.length) continue;
      const sleeping = (!x.onRq && x.pending === null) || x.delayed;
      if (sleeping && x.wakes[x.nextAct] < tw) { tw = x.wakes[x.nextAct]; wx = x; }
    }
    const tn = Math.min(tc, tw, nt);
    if (tn > horizon) { t = horizon; updateCurr(); break; }
    t = tn;
    if (tn === tc && c) {
      updateCurr();
      if (c.nextAct < c.wakes.length && c.wakes[c.nextAct] <= t) {
        const rel = c.wakes[c.nextAct++];
        c.remaining = c.work;
        c.lat.push(t - rel);
        c.latAt.push(rel);
      } else sleep();
    } else if (tn === tw && wx) {
      wx.nextAct++;
      wake(wx, t);
      if (need) schedule();
    } else {
      updateCurr();
      if (need) schedule();
      nt += TICK;
    }
    snap();
  }
  return { runs, lat: ents.map((x) => x.lat), latAt: ents.map((x) => x.latAt), snaps, wakes: wakeRecs, cpu };
}

/** State at an arbitrary time: the last snapshot, with the running task's virtual time advanced. */
export function stateAt(r: Result, specs: TaskSpec[], t: number): Snap {
  let lo = 0, hi = r.snaps.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (r.snaps[mid].t <= t) lo = mid; else hi = mid - 1;
  }
  const s = r.snaps[lo];
  const e = s.e.map((x) => ({ ...x }));
  if (s.curr !== null) e[s.curr].v += ((t - s.t) * 1024) / WEIGHTS[specs[s.curr].nice + 20];
  let a = 0, l = 0;
  e.forEach((x, i) => { if (x.onRq) { a += x.v * WEIGHTS[specs[i].nice + 20]; l += WEIGHTS[specs[i].nice + 20]; } });
  return { t, V: l ? a / l : s.V, curr: s.curr, e };
}

/** Deterministic generator (mulberry32) so the figure and its tests see the same run. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** The slicelat experiment: two CPU-bound tasks and a periodic probe released every 10 to 15 ms. */
export function probeSpecs(slice: number, work: number, seconds: number, seed: number): { specs: TaskSpec[]; tick0: number } {
  const r = rng(seed);
  const wakes: number[] = [];
  for (let t = 300000; ; ) {
    t += 10000 + r() * 5000;
    if (t >= seconds * 1e6) break;
    wakes.push(t);
  }
  return {
    specs: [
      { name: "hog A", nice: 0, slice: 0, kind: "hog" },
      { name: "hog B", nice: 0, slice: 0, kind: "hog" },
      { name: "probe", nice: 0, slice, kind: "periodic", wakes, work },
    ],
    tick0: r() * TICK,
  };
}

export function quantile(sorted: number[], p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))];
}

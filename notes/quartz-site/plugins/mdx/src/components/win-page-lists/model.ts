// A simulation of the Windows memory manager's page lists, driven by page
// reference traces of real programs. It is a model, not Windows: it keeps the
// structure that Windows Internals and Microsoft's documentation describe
// (per-process working sets aged by accessed bits, a working set manager that
// trims when available memory runs low, FIFO standby and modified lists, a
// modified page writer, zeroed and free lists, one or eight standby lists by
// page priority, and SuperFetch-style prefetch into free memory) with
// thresholds chosen for a small machine. No DOM access, so the tests and the
// build can run it.
//
// Time advances in passes. In each pass every running process touches the set
// of pages its trace recorded for one epoch (1,000,000 memory accesses), then the
// working set manager ages and trims, the modified page writer runs, and the
// zero page thread zeroes the free list.

export interface Trace {
  /** Distinct pages, numbered 0..pages-1 in order of first touch. */
  pages: number;
  /** epochs[e] = sorted page numbers touched in epoch e. */
  epochs: Uint32Array[];
  /** writes[e][i] = 1 if epochs[e][i] was written in epoch e. */
  writes: Uint8Array[];
  /** code[p] = 1 if page p was fetched as an instruction in its first epoch (image-backed). */
  code: Uint8Array;
}

/** One process in a scenario. */
export interface ProcSpec {
  trace: Trace;
  /** Page priority, 0..7; 5 is Windows' default (MEMORY_PRIORITY_NORMAL). */
  priority: number;
  /** Hard working set maximum in pages (SetProcessWorkingSetSizeEx with QUOTA_LIMITS_HARDWS_MAX_ENABLE); Infinity = none. */
  wsMax: number;
}

/** What runs in one pass: [process, epoch] pairs, in order. An exit removes a process. */
export interface Pass {
  run: [number, number][];
  exit?: number[];
  /** Phase index for display and per-phase counting. */
  phase: number;
}

export interface Config {
  frames: number;
  /** true: eight standby lists, repurposed lowest priority first (Vista and later). false: one FIFO list. */
  priorityLists: boolean;
  /** Prefetch the processes' most recently repurposed pages into free memory after an exit. */
  superfetch: boolean;
}

// Page states.
export const UNTOUCHED = 0;
export const WS = 1;
export const STANDBY = 2;
export const MODIFIED = 3;
/** The frame was repurposed; the page's only copy is on disk. */
export const DISK = 4;
export const GONE = 5;

// What happened to a watched page during a pass (bit flags; several can happen in one pass).
export const EV_FIRST = 1;
export const EV_SOFT = 2;
export const EV_HARD = 4;
/** Trimmed from the working set to the standby or modified list. */
export const EV_TRIM = 8;
/** Written by the modified page writer, moving it from modified to standby. */
export const EV_WRITE = 16;
/** Its standby frame was taken for another page. */
export const EV_REPURPOSE = 32;
/** Read back into standby by prefetch. */
export const EV_PREFETCH = 64;

/** The life of every page of one process: state at the end of each pass, and what happened during it. */
export interface Life {
  pages: number;
  passes: number;
  /** state[pass * pages + page], one of the page states above. */
  state: Uint8Array;
  /** events[pass * pages + page], EV_* flags. */
  events: Uint8Array;
}

export interface Counts {
  soft: number;
  hard: number;
  first: number;
}

export interface Snapshot {
  /** Per process: pages in the working set, on standby, on the modified list. */
  ws: number[];
  standby: number[];
  modified: number[];
  /** Zeroed + free frames. */
  avail0: number;
  /** Faults per process during this pass. */
  soft: number[];
  hard: number[];
  first: number[];
}

export interface Result {
  snaps: Snapshot[];
  /** totals[phase][proc] */
  phases: Counts[][];
  totals: Counts[];
  /** Pages written by the modified page writer. */
  writes: number;
  /** Pages read by prefetch. */
  prefetched: number;
  /** Standby pages repurposed. */
  repurposed: number;
  /** Present when simulate() was asked to watch a process. */
  life?: Life;
}

/** Thresholds of the simulated working set manager and modified page writer, in frames. */
export function thresholds(frames: number) {
  const low = Math.max(8, Math.round(frames * 0.04));
  return { low, high: 2 * low, modMax: Math.max(16, Math.round(frames * 0.08)) };
}

interface P {
  spec: ProcSpec;
  state: Uint8Array;
  dirty: Uint8Array;
  accessed: Uint8Array;
  age: Uint16Array;
  /** Stamp of the page's current list entry, for lazy deletion from the FIFO queues. */
  stamp: Uint32Array;
  /** When the page was last repurposed (for SuperFetch's most-recent-first order). */
  evicted: Float64Array;
  wsList: number[];
  ws: number;
  standby: number;
  modified: number;
  alive: boolean;
}

/** A FIFO of [proc, page, stamp] triples with a moving head. */
class Fifo {
  q: number[] = [];
  h = 0;
  push(p: number, page: number, s: number) {
    this.q.push(p, page, s);
  }
  compact() {
    if (this.h > 3 * 4096 && this.h * 2 > this.q.length) {
      this.q = this.q.slice(this.h);
      this.h = 0;
    }
  }
}

export function simulate(procs: ProcSpec[], passes: Pass[], cfg: Config, watch = -1): Result {
  const N = cfg.frames;
  const life: Life | undefined =
    watch >= 0
      ? {
          pages: procs[watch].trace.pages,
          passes: passes.length,
          state: new Uint8Array(procs[watch].trace.pages * passes.length),
          events: new Uint8Array(procs[watch].trace.pages * passes.length),
        }
      : undefined;
  let passNo = 0;
  const note = (pi: number, page: number, ev: number) => {
    if (life && pi === watch) life.events[passNo * life.pages + page] |= ev;
  };
  const T = thresholds(N);
  const ps: P[] = procs.map((spec) => {
    const n = spec.trace.pages;
    return {
      spec,
      state: new Uint8Array(n),
      dirty: new Uint8Array(n),
      accessed: new Uint8Array(n),
      age: new Uint16Array(n),
      stamp: new Uint32Array(n),
      evicted: new Float64Array(n).fill(-1),
      wsList: [],
      ws: 0,
      standby: 0,
      modified: 0,
      alive: true,
    };
  });
  let zeroed = N;
  let free = 0;
  let stamp = 0;
  let clock = 0;
  let writes = 0;
  let prefetched = 0;
  let repurposed = 0;
  const standbyQ: Fifo[] = Array.from({ length: cfg.priorityLists ? 8 : 1 }, () => new Fifo());
  const modQ = new Fifo();
  const nPhases = passes.reduce((m, p) => Math.max(m, p.phase + 1), 0);
  const phases: Counts[][] = Array.from({ length: nPhases }, () => procs.map(() => ({ soft: 0, hard: 0, first: 0 })));
  const totals: Counts[] = procs.map(() => ({ soft: 0, hard: 0, first: 0 }));
  const snaps: Snapshot[] = [];

  const qFor = (pi: number) => standbyQ[cfg.priorityLists ? ps[pi].spec.priority : 0];
  const valid = (q: Fifo, i: number, want: number) => {
    const p = ps[q.q[i]];
    const page = q.q[i + 1];
    return p.state[page] === want && p.stamp[page] === q.q[i + 2];
  };
  const toStandby = (pi: number, page: number) => {
    const p = ps[pi];
    p.state[page] = STANDBY;
    p.stamp[page] = ++stamp;
    p.standby++;
    qFor(pi).push(pi, page, stamp);
  };
  const toModified = (pi: number, page: number) => {
    const p = ps[pi];
    p.state[page] = MODIFIED;
    p.stamp[page] = ++stamp;
    p.modified++;
    modQ.push(pi, page, stamp);
  };
  /** Removes a page from its working set (it must be in WS) and puts it on the right list. */
  const trimPage = (pi: number, page: number) => {
    const p = ps[pi];
    p.ws--;
    p.accessed[page] = 0;
    note(pi, page, EV_TRIM);
    if (p.dirty[page]) toModified(pi, page);
    else toStandby(pi, page);
  };
  /** The modified page writer: writes the oldest modified pages until at most `keep` remain. */
  const writeModified = (keep: number) => {
    let total = ps.reduce((s, p) => s + p.modified, 0);
    while (total > keep && modQ.h < modQ.q.length) {
      const i = modQ.h;
      modQ.h += 3;
      if (!valid(modQ, i, MODIFIED)) continue;
      const pi = modQ.q[i];
      const page = modQ.q[i + 1];
      ps[pi].modified--;
      ps[pi].dirty[page] = 0;
      total--;
      writes++;
      note(pi, page, EV_WRITE);
      toStandby(pi, page);
    }
    modQ.compact();
  };
  /** Takes the oldest page from the lowest-priority non-empty standby list; returns false if all are empty. */
  const repurpose = (): boolean => {
    for (const q of standbyQ) {
      while (q.h < q.q.length) {
        const i = q.h;
        q.h += 3;
        if (!valid(q, i, STANDBY)) continue;
        const p = ps[q.q[i]];
        const page = q.q[i + 1];
        p.state[page] = DISK;
        p.standby--;
        p.evicted[page] = clock++;
        repurposed++;
        note(q.q[i], page, EV_REPURPOSE);
        q.compact();
        return true;
      }
    }
    return false;
  };
  /**
   * Returns trim candidates (pages not touched in the last pass): lowest memory
   * priority first, then oldest first. Microsoft documents memory priority as a
   * hint that applies when other factors are equal; ordering by priority first
   * is this model's choice and makes the hint stronger than that.
   */
  const candidates = (): [number, number][] => {
    const out: [number, number, number, number][] = [];
    ps.forEach((p, pi) => {
      if (!p.alive) return;
      for (const page of p.wsList) {
        if (p.state[page] !== WS) continue;
        if (p.age[page] >= 1) out.push([pi, page, p.age[page], p.spec.priority]);
      }
    });
    out.sort((a, b) => a[3] - b[3] || b[2] - a[2] || a[0] - b[0] || a[1] - b[1]);
    return out.map((c) => [c[0], c[1]]);
  };
  /** Emergency: trims the faulting process's own oldest working set page (local replacement). */
  const trimOwn = (pi: number, except: number): boolean => {
    const p = ps[pi];
    // Passes since the last access: 0 if touched in this pass.
    const since = (page: number) => (p.accessed[page] ? 0 : p.age[page] + 1);
    let best = -1;
    let bestAge = -1;
    for (const page of p.wsList) {
      if (p.state[page] !== WS || page === except) continue;
      const a = since(page);
      if (a > bestAge || (a === bestAge && page < best)) {
        best = page;
        bestAge = a;
      }
    }
    if (best < 0) return false;
    trimPage(pi, best);
    return true;
  };
  /** A frame for a fault: demand-zero faults prefer the zeroed list, reads the free list. */
  const frame = (pi: number, page: number, zero: boolean): void => {
    for (;;) {
      if (zero && zeroed > 0) return void zeroed--;
      if (free > 0) return void free--;
      if (zeroed > 0) return void zeroed--;
      if (repurpose()) return;
      if (ps.some((p) => p.modified > 0)) {
        writeModified(0);
        continue;
      }
      // Every frame is in a working set: trim the faulting process, then any other.
      if (trimOwn(pi, page)) continue;
      const other = ps.findIndex((p, j) => j !== pi && p.alive && p.ws > 0);
      if (other < 0) throw new Error("no frame available");
      trimOwn(other, -1);
    }
  };
  const addToWs = (pi: number, page: number, dirty: boolean) => {
    const p = ps[pi];
    p.state[page] = WS;
    p.dirty[page] = dirty ? 1 : 0;
    p.accessed[page] = 1;
    p.age[page] = 0;
    p.ws++;
    p.wsList.push(page);
    if (p.ws > p.spec.wsMax) trimOwn(pi, page);
  };
  /** Drops stale and duplicate entries (a page trimmed and faulted back is pushed again). */
  const rebuildWs = (p: P) => {
    const seen = new Set<number>();
    p.wsList = p.wsList.filter((page) => p.state[page] === WS && !seen.has(page) && (seen.add(page), true));
  };
  const compactWs = (p: P) => {
    if (p.wsList.length > 2 * p.ws + 64) rebuildWs(p);
  };

  for (const pass of passes) {
    const soft = procs.map(() => 0);
    const hard = procs.map(() => 0);
    const first = procs.map(() => 0);
    for (const [pi, e] of pass.run) {
      const p = ps[pi];
      const tr = p.spec.trace;
      const pages = tr.epochs[e];
      const w = tr.writes[e];
      for (let i = 0; i < pages.length; i++) {
        const page = pages[i];
        const write = w[i] === 1;
        const s = p.state[page];
        if (s === WS) {
          p.accessed[page] = 1;
          if (write) p.dirty[page] = 1;
        } else if (s === STANDBY) {
          p.standby--;
          soft[pi]++;
          note(pi, page, EV_SOFT);
          addToWs(pi, page, write);
        } else if (s === MODIFIED) {
          p.modified--;
          soft[pi]++;
          note(pi, page, EV_SOFT);
          addToWs(pi, page, true);
        } else if (s === UNTOUCHED) {
          first[pi]++;
          note(pi, page, EV_FIRST);
          const image = tr.code[page] === 1;
          frame(pi, page, !image);
          // A demand-zero page has no copy on disk until the modified page writer makes one.
          addToWs(pi, page, image ? write : true);
        } else if (s === DISK) {
          hard[pi]++;
          note(pi, page, EV_HARD);
          frame(pi, page, false);
          addToWs(pi, page, write);
        }
      }
      compactWs(p);
    }
    for (const pi of pass.exit ?? []) {
      const p = ps[pi];
      free += p.ws + p.standby + p.modified;
      p.ws = p.standby = p.modified = 0;
      p.state.fill(GONE);
      p.wsList = [];
      p.alive = false;
    }
    // The working set manager: age, then trim if available memory is low.
    for (const p of ps) {
      if (!p.alive) continue;
      rebuildWs(p);
      for (const page of p.wsList) {
        if (p.state[page] !== WS) continue;
        if (p.accessed[page]) {
          p.accessed[page] = 0;
          p.age[page] = 0;
        } else if (p.age[page] < 65535) p.age[page]++;
      }
    }
    const standbyTotal = () => ps.reduce((s, p) => s + p.standby, 0);
    let avail = zeroed + free + standbyTotal();
    if (avail < T.low) {
      for (const [pi, page] of candidates()) {
        if (avail >= T.high) break;
        trimPage(pi, page);
        avail++;
      }
    }
    for (const p of ps) compactWs(p);
    // The modified page writer.
    const modTotal = ps.reduce((s, p) => s + p.modified, 0);
    if (modTotal > T.modMax) writeModified(Math.floor(T.modMax / 4));
    else if (zeroed + free + standbyTotal() < T.low) writeModified(0);
    // SuperFetch: after an exit, read the most recently repurposed pages back
    // into standby while free memory stays above the low threshold.
    if (cfg.superfetch && (pass.exit?.length ?? 0) > 0) {
      const want: [number, number, number][] = [];
      ps.forEach((p, pi) => {
        if (!p.alive) return;
        for (let page = 0; page < p.state.length; page++) {
          if (p.state[page] === DISK && p.evicted[page] >= 0) want.push([pi, page, p.evicted[page]]);
        }
      });
      want.sort((a, b) => b[2] - a[2]);
      for (const [pi, page] of want) {
        if (zeroed + free <= T.high) break;
        if (free > 0) free--;
        else zeroed--;
        ps[pi].dirty[page] = 0;
        toStandby(pi, page);
        prefetched++;
        note(pi, page, EV_PREFETCH);
      }
    }
    // The zero page thread.
    zeroed += free;
    free = 0;
    for (let pi = 0; pi < procs.length; pi++) {
      const c = phases[pass.phase][pi];
      c.soft += soft[pi];
      c.hard += hard[pi];
      c.first += first[pi];
      totals[pi].soft += soft[pi];
      totals[pi].hard += hard[pi];
      totals[pi].first += first[pi];
    }
    if (life) life.state.set(ps[watch].state, passNo * life.pages);
    passNo++;
    snaps.push({
      ws: ps.map((p) => p.ws),
      standby: ps.map((p) => p.standby),
      modified: ps.map((p) => p.modified),
      avail0: zeroed + free,
      soft,
      hard,
      first,
    });
  }
  return { snaps, phases, totals, writes, prefetched, repurposed, life };
}

// ---------------------------------------------------------------------------
// Trace decoding. A packed trace is base64 of: for each epoch, a varint count
// then that many varint gaps between sorted page numbers (first gap from -1);
// write flags are a separate base64 bitset over all entries in order; code
// flags a bitset over pages.

export interface Packed {
  pages: number;
  epochs: number;
  ids: string;
  w: string;
  code: string;
}

function b64(s: string): Uint8Array {
  if (typeof atob === "function") {
    const bin = atob(s);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Node without atob (older versions).
  const B = (globalThis as unknown as { Buffer: { from(s: string, e: string): Uint8Array } }).Buffer;
  return new Uint8Array(B.from(s, "base64"));
}

export function unpack(pk: Packed): Trace {
  const bytes = b64(pk.ids);
  const wbits = b64(pk.w);
  const cbits = b64(pk.code);
  let pos = 0;
  const varint = () => {
    let v = 0;
    let shift = 0;
    for (;;) {
      const b = bytes[pos++];
      v += (b & 0x7f) * 2 ** shift;
      if (b < 0x80) return v;
      shift += 7;
    }
  };
  const epochs: Uint32Array[] = [];
  const writes: Uint8Array[] = [];
  let k = 0;
  for (let e = 0; e < pk.epochs; e++) {
    const n = varint();
    const ids = new Uint32Array(n);
    const w = new Uint8Array(n);
    let prev = -1;
    for (let i = 0; i < n; i++) {
      prev += varint() + 1;
      ids[i] = prev;
      w[i] = (wbits[k >> 3] >> (k & 7)) & 1;
      k++;
    }
    epochs.push(ids);
    writes.push(w);
  }
  const code = new Uint8Array(pk.pages);
  for (let p = 0; p < pk.pages; p++) code[p] = (cbits[p >> 3] >> (p & 7)) & 1;
  return { pages: pk.pages, epochs, writes, code };
}

// ---------------------------------------------------------------------------
// The two scenarios the note uses.

/** Two programs run side by side, one epoch each per pass; each exits when its trace ends. */
export function sideBySide(a: Trace, b: Trace): Pass[] {
  const n = Math.max(a.epochs.length, b.epochs.length);
  const passes: Pass[] = [];
  for (let e = 0; e < n; e++) {
    const run: [number, number][] = [];
    if (e < a.epochs.length) run.push([0, e]);
    if (e < b.epochs.length) run.push([1, e]);
    const exit: number[] = [];
    if (e === a.epochs.length - 1) exit.push(0);
    if (e === b.epochs.length - 1) exit.push(1);
    passes.push({ run, exit, phase: 0 });
  }
  return passes;
}

/**
 * The idle-user scenario: the user's program (process 0) runs its whole
 * trace, goes idle while a background job (process 1) runs its trace and
 * exits, the machine idles for `gap` passes, then the user's program runs its
 * trace again. Phases: 0 user active, 1 job, 2 idle, 3 user returns.
 */
export function afterLunch(user: Trace, job: Trace, gap: number): Pass[] {
  const passes: Pass[] = [];
  for (let e = 0; e < user.epochs.length; e++) passes.push({ run: [[0, e]], phase: 0 });
  for (let e = 0; e < job.epochs.length; e++) {
    passes.push({ run: [[1, e]], exit: e === job.epochs.length - 1 ? [1] : [], phase: 1 });
  }
  for (let g = 0; g < gap; g++) passes.push({ run: [], phase: 2 });
  for (let e = 0; e < user.epochs.length; e++) passes.push({ run: [[0, e]], phase: 3 });
  return passes;
}

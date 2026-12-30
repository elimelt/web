// A small multiprogrammed machine. Programs replay recorded page references and
// share one processor, a fixed number of page frames and one paging disk that
// serves one fault at a time. Time is counted in references: using a page that
// is in memory takes 1, and a fault takes `fault` once the disk gets to it.

export type Policy = "lru" | "fifo" | "oracle";

export interface Program {
  name: string;
  /** Page numbers in the order they are used, replayed from the start at the end. */
  refs: Uint8Array;
  pages: number;
}

export interface Settings {
  frames: number;
  fault: number;
  /** A program computes for `burst` references, then waits about `input` for a device of its own. */
  burst: number;
  input: number;
  /** Longest turn on the processor. */
  slice: number;
  /** The window T of the working set, in the program's own references. */
  window: number;
}

export const SETTINGS: Settings = { frames: 256, fault: 10_000, burst: 40_000, input: 80_000, slice: 2_000, window: 50_000 };

/** Pages assumed for a program that has never run. */
const GUESS = 32;

export class Job {
  readonly program: Program;
  /** Next position in the recording. */
  pos: number;
  /** Own references so far: the program's virtual time. */
  v = 0;
  /** References in one run, how many runs are left, and where the present one ends. */
  readonly length: number;
  runs: number;
  ends: number;
  /** When the last run ended. */
  finished = -1;
  running = false;
  /** When it was in, as [from, to] pairs. */
  readonly stays: [number, number][] = [];
  readyAt = 0;
  nextInput = 0;
  enteredV = 0;
  /** Its working set when it last ran, to decide whether it fits. */
  estimate = GUESS;
  /** Per page: in memory or not, last use in own time and in machine time, time of loading. */
  readonly here: Uint8Array;
  readonly usedV: Float64Array;
  readonly used: Float64Array;
  readonly loaded: Float64Array;
  held = 0;
  faults = 0;

  constructor(program: Program, start = 0, length = Infinity, runs = 1) {
    this.program = program;
    this.pos = start % program.refs.length;
    this.length = length;
    this.ends = length;
    this.runs = runs;
    this.here = new Uint8Array(program.pages);
    this.usedV = new Float64Array(program.pages).fill(-Infinity);
    this.used = new Float64Array(program.pages);
    this.loaded = new Float64Array(program.pages);
  }

  /** The size of W(t, T): pages used in its last T references, whether or not they are in memory. */
  need(window: number): number {
    let n = 0;
    for (let p = 0; p < this.usedV.length; p++) if (this.usedV[p] >= this.v - window) n++;
    return n;
  }

  /** Own references until page p is used again. */
  until(p: number): number {
    const { refs } = this.program;
    if (refs[this.pos] === p) return 0;
    const since = this.v - this.usedV[p];
    const last = (((this.pos - since) % refs.length) + refs.length) % refs.length;
    return gaps(refs)[last] - since;
  }
}

const known = new WeakMap<Uint8Array, Int32Array>();
/** For every position of a recording, the distance to the next use of the same page. */
export function gaps(refs: Uint8Array): Int32Array {
  let out = known.get(refs);
  if (!out) {
    const n = refs.length;
    const next = new Int32Array(256);
    out = new Int32Array(n);
    for (let i = 2 * n - 1; i >= 0; i--) {
      if (i < n) out[i] = next[refs[i]] - i;
      next[refs[i % n]] = i;
    }
    known.set(refs, out);
  }
  return out;
}

export class Machine {
  readonly settings: Settings;
  readonly jobs: Job[];
  policy: Policy = "lru";
  /**
   * Who lets programs in: a number keeps that many running, in the order of
   * `jobs`, "fit" is Denning's rule, and null leaves it to admit() and remove().
   */
  admission: number | "fit" | null = null;
  now = 0;
  /** Time the processor has spent on programs. */
  worked = 0;
  private free: number;
  private diskFree = 0;
  private turn = 0;
  private seed = 1;

  constructor(jobs: Job[], settings: Partial<Settings> = {}) {
    this.jobs = jobs;
    this.settings = { ...SETTINGS, ...settings };
    this.free = this.settings.frames;
  }

  admit(job: Job): void {
    if (job.running || job.finished >= 0) return;
    job.running = true;
    job.enteredV = job.v;
    job.nextInput ||= this.settings.burst;
    job.stays.push([this.now, -1]);
  }

  /** Takes a program out and gives its frames back. */
  remove(job: Job): void {
    if (!job.running) return;
    job.running = false;
    job.estimate = job.need(this.settings.window);
    job.stays.at(-1)![1] = this.now;
    this.free += job.held;
    job.held = 0;
    job.here.fill(0);
  }

  /** The program ended, and another run of it starts with nothing in memory. */
  private restart(job: Job): void {
    job.estimate = job.need(this.settings.window);
    job.enteredV = job.v;
    this.free += job.held;
    job.held = 0;
    job.here.fill(0);
    job.usedV.fill(-Infinity);
    job.ends += job.length;
  }

  private drop(job: Job, page: number): void {
    job.here[page] = 0;
    job.held--;
    this.free++;
  }

  /** Drops the page with the highest score; false if none reaches `least`. */
  private dropWorst(score: (job: Job, page: number) => number, least = -Infinity): boolean {
    let most = least;
    let job: Job | null = null;
    let page = 0;
    for (const j of this.jobs) {
      if (!j.held) continue;
      for (let p = 0; p < j.here.length; p++) {
        if (!j.here[p]) continue;
        const s = score(j, p);
        if (s > most || (s === most && !job)) {
          most = s;
          job = j;
          page = p;
        }
      }
    }
    if (job) this.drop(job, page);
    return job !== null;
  }

  private makeRoom(needy: Job): void {
    if (this.admission === "fit") {
      // Under Denning's rule a page leaves only after a window without use.
      if (this.dropWorst((j, p) => j.v - j.usedV[p], this.settings.window + 1)) return;
      // If every page is in some window, a whole program leaves: the last in line.
      const last = this.jobs.findLast((j) => j.running && j !== needy);
      if (last) this.remove(last);
      else this.dropWorst((j, p) => j.v - j.usedV[p]);
    } else if (this.policy === "lru") this.dropWorst((j, p) => -j.used[p]);
    else if (this.policy === "fifo") this.dropWorst((j, p) => -j.loaded[p]);
    else this.dropWorst((j, p) => j.until(p));
  }

  private letIn(): void {
    if (this.admission === null) return;
    const running = this.jobs.filter((j) => j.running);
    const { window, frames } = this.settings;
    // A program that has just come in hasn't shown a full window yet.
    let sum = 0;
    for (const j of running) sum += Math.max(j.need(window), j.v < j.enteredV + window ? j.estimate : 0);
    let n = running.length;
    for (const j of this.jobs) {
      if (j.running || j.finished >= 0) continue;
      if (this.admission === "fit" ? n > 0 && sum + j.estimate > frames : n >= this.admission) break;
      this.admit(j);
      sum += j.estimate;
      n++;
    }
  }

  /** The next program that can use the processor, taking turns. */
  private pick(): Job | null {
    const { jobs } = this;
    for (let k = 0; k < jobs.length; k++) {
      const i = (this.turn + k) % jobs.length;
      if (jobs[i].running && jobs[i].readyAt <= this.now) {
        this.turn = (i + 1) % jobs.length;
        return jobs[i];
      }
    }
    return null;
  }

  /** Runs until `until`, or until every job is done. */
  run(until: number): void {
    const { fault, burst, input, slice } = this.settings;
    while (this.now < until) {
      this.letIn();
      const job = this.pick();
      if (!job) {
        const wake = Math.min(...this.jobs.filter((j) => j.running).map((j) => j.readyAt));
        if (wake === Infinity && this.jobs.every((j) => j.finished >= 0)) return;
        this.now = Math.min(until, wake);
        continue;
      }
      const { refs } = job.program;
      const { here, used, usedV } = job;
      const stop = Math.min(job.v + slice, job.nextInput, job.ends, job.v + until - this.now);
      const from = job.v;
      while (job.v < stop) {
        const p = refs[job.pos];
        if (!here[p]) break;
        used[p] = this.now;
        usedV[p] = job.v;
        if (++job.pos === refs.length) job.pos = 0;
        job.v++;
        this.now++;
      }
      this.worked += job.v - from;
      if (job.v >= job.ends) {
        if (--job.runs) this.restart(job);
        else {
          job.finished = this.now;
          this.remove(job);
        }
      } else if (job.v === job.nextInput) {
        job.nextInput += burst;
        this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
        job.readyAt = this.now + Math.floor(input * (0.5 + this.seed / 2 ** 32));
      } else if (job.v < stop) {
        const p = refs[job.pos];
        if (!this.free) this.makeRoom(job);
        this.free--;
        job.held++;
        job.faults++;
        here[p] = 1;
        used[p] = job.loaded[p] = this.now;
        usedV[p] = job.v;
        this.diskFree = Math.max(this.diskFree, this.now) + fault;
        job.readyAt = this.diskFree;
      }
    }
  }
}

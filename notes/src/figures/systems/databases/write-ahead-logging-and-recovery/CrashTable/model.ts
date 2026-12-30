// Two transactions, each a sale, on two pages, a write-ahead log, a crash at any step and the
// recovery after it. The same rules as wal.py in the note's experiments, which
// the test compares with this over every schedule.

export type PageId = "stock" | "sold";
export const PAGES: PageId[] = ["stock", "sold"];
export const START: Record<PageId, number> = { stock: 10, sold: 0 };

export interface Step {
  tx: "T1" | "T2";
  /** Absent on a commit. */
  page?: PageId;
  delta?: number;
}

export const STEPS: Step[] = [
  { tx: "T1", page: "stock", delta: -2 },
  { tx: "T1", page: "sold", delta: 2 },
  { tx: "T1" },
  { tx: "T2", page: "stock", delta: -3 },
  { tx: "T2", page: "sold", delta: 3 },
  { tx: "T2" },
];

export interface Rules {
  /** A page's log records are flushed before the page is written. */
  logFirst: boolean;
  /** The log is flushed before a commit is acknowledged. */
  commitFlushes: boolean;
  /** Redo skips the records that the page's LSN covers. */
  compares: boolean;
}
export const SOUND: Rules = { logFirst: true, commitFlushes: true, compares: true };

export interface Page {
  n: number;
  lsn: number;
}

/** One log record's effect on its page during recovery. */
export interface Act {
  kind: "has" | "redo" | "undo";
  lsn: number;
  delta: number;
}

export interface Outcome {
  /** Memory after each step, up to the crash. */
  memory: Record<PageId, Page>[];
  /** Records 1 to flushed survived the crash. */
  flushed: number;
  disk: Record<PageId, Page>;
  acts: Record<PageId, Act[]>;
  final: Record<PageId, number>;
  told: string[];
  kept: string[];
  /** A transaction was acknowledged and is lost. */
  lost: boolean;
  /** The pages hold something other than the committed transactions. */
  mixed: boolean;
  right: boolean;
}

/** A schedule: for each step before the crash, which pages are written after it (bit 0 stock, bit 1 sold). */
export type Writes = number[];

/** Runs the program for writes.length steps, cuts the power and recovers. */
export function crash(writes: Writes, rules: Rules = SOUND): Outcome {
  const pages = blank();
  const disk = blank();
  const memory: Outcome["memory"] = [];
  const told: string[] = [];
  let flushed = 0;
  writes.forEach((write, i) => {
    const { tx, page, delta } = STEPS[i];
    const lsn = i + 1;
    if (page) pages[page] = { n: pages[page].n + delta!, lsn };
    else {
      if (rules.commitFlushes) flushed = lsn;
      told.push(tx);
    }
    PAGES.forEach((p, bit) => {
      if (!((write >> bit) & 1)) return;
      if (rules.logFirst) flushed = lsn;
      disk[p] = { ...pages[p] };
    });
    memory.push({ stock: { ...pages.stock }, sold: { ...pages.sold } });
  });

  const log = STEPS.slice(0, flushed);
  const kept = log.filter((r) => !r.page).map((r) => r.tx as string);
  const acts: Outcome["acts"] = { stock: [], sold: [] };
  const final = { stock: disk.stock.n, sold: disk.sold.n };
  log.forEach(({ page, delta }, i) => {
    if (!page) return;
    const seen = rules.compares && disk[page].lsn >= i + 1;
    if (!seen) final[page] += delta!;
    acts[page].push({ kind: seen ? "has" : "redo", lsn: i + 1, delta: delta! });
  });
  for (let i = log.length - 1; i >= 0; i--) {
    const { tx, page, delta } = log[i];
    if (!page || kept.includes(tx)) continue;
    final[page] -= delta!;
    acts[page].push({ kind: "undo", lsn: i + 1, delta: delta! });
  }

  const want = { ...START };
  for (const { tx, page, delta } of STEPS) if (page && kept.includes(tx)) want[page] += delta!;
  const lost = told.some((t) => !kept.includes(t));
  const mixed = PAGES.some((p) => final[p] !== want[p]);
  return { memory, flushed, disk, acts, final, told, kept, lost, mixed, right: !lost && !mixed };
}

const blank = (): Record<PageId, Page> => ({ stock: { n: START.stock, lsn: 0 }, sold: { n: START.sold, lsn: 0 } });

/** Every choice of page writes for every place of the crash: 1 + 4 + ... + 4^6 of them. */
export function* schedules(): Generator<Writes> {
  for (let k = 0; k <= STEPS.length; k++) {
    for (let x = 0; x < 4 ** k; x++) yield Array.from({ length: k }, (_, i) => Math.floor(x / 4 ** (k - 1 - i)) % 4);
  }
}

export interface Tally {
  ways: number;
  wrong: number;
  lost: number;
  mixed: number;
  /** Wrong ones with the fewest page writes, one for each different ending. */
  examples: Writes[];
}

export function tally(rules: Rules): Tally {
  const found = new Map<string, Writes>();
  let ways = 0;
  let wrong = 0;
  let lost = 0;
  let mixed = 0;
  for (const writes of schedules()) {
    ways++;
    const o = crash(writes, rules);
    if (o.right) continue;
    wrong++;
    lost += Number(o.lost);
    mixed += Number(o.mixed);
    const key = [o.final.stock, o.final.sold, ...o.told].join();
    const known = found.get(key);
    if (!known || cost(writes) < cost(known)) found.set(key, writes);
  }
  return { ways, wrong, lost, mixed, examples: [...found.values()].sort((a, b) => cost(a) - cost(b)) };
}

const cost = (w: Writes): number => w.reduce((s, x) => s + (x & 1) + (x >> 1), 0) * 10 + w.length;

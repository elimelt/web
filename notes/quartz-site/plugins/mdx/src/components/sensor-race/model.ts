// Two things for the openat sensor figure.
//
// 1. A timeline simulation (illustrative times, not measured) of one openat()
//    call by thread A while thread B changes byte 8 of the path in user
//    memory. The order of events on A follows the kernel: the
//    sys_enter_openat tracepoint runs first and its BPF program copies the
//    path from user memory (copy 1, bpf_probe_read_user_str); then
//    do_sys_openat2() calls getname(), which copies it again
//    (copy 2, strncpy_from_user in getname_flags(), fs/namei.c); the lookup
//    uses only that kernel copy; and security_file_open() runs the LSM
//    file_open hooks on the file that was opened. A read sees B's write when
//    the write comes strictly before the read.
//    In the "page not present" scenario the page holding the path was dropped
//    (MADV_DONTNEED) just before the call and nothing writes it: copy 1 fails
//    with -EFAULT because a non-sleepable BPF program may not take a page
//    fault, and copy 2 takes the fault, reads the page back in and succeeds.
//
// 2. Summaries of the measured runs in data.ts.
//
// No DOM access: the tests and render.ts run this in Node.

import { ROWS, type Row } from "./data";

export type Ch = "a" | "b";
export type Scenario = "race" | "fault";
export type Verdict = "match" | "saw-a-opened-b" | "saw-b-opened-a" | "read-failed";

export const EFAULT = 14;
export const PATH = (c: Ch): string => `/tmp/tt/${c}`;
export const other = (c: Ch): Ch => (c === "a" ? "b" : "a");

/** Thread A's steps on the simulated time axis, 0 to END. */
export interface Step {
  key: "entry" | "tracepoint" | "fault" | "getname" | "lookup" | "lsm" | "return";
  from: number;
  to: number;
  label: string;
}

export const END = 100;

export interface Timeline {
  steps: Step[];
  copy1: number;
  copy2: number;
}

/** Thread A's steps. The page fault in getname() only happens in the fault scenario. */
export function timeline(scenario: Scenario): Timeline {
  if (scenario === "fault") {
    return {
      copy1: 15,
      copy2: 54,
      steps: [
        { key: "entry", from: 0, to: 4, label: "syscall entry" },
        { key: "tracepoint", from: 8, to: 20, label: "tracepoint BPF program: copy 1" },
        { key: "fault", from: 26, to: 50, label: "getname(): page fault, page read back in" },
        { key: "getname", from: 50, to: 58, label: "getname(): copy 2" },
        { key: "lookup", from: 62, to: 80, label: "lookup on the kernel copy" },
        { key: "lsm", from: 84, to: 88, label: "LSM file_open" },
        { key: "return", from: 94, to: 98, label: "return" },
      ],
    };
  }
  return {
    copy1: 15,
    copy2: 38,
    steps: [
      { key: "entry", from: 0, to: 4, label: "syscall entry" },
      { key: "tracepoint", from: 8, to: 20, label: "tracepoint BPF program: copy 1" },
      { key: "getname", from: 32, to: 44, label: "getname(): copy 2" },
      { key: "lookup", from: 50, to: 74, label: "lookup on the kernel copy" },
      { key: "lsm", from: 80, to: 84, label: "LSM file_open" },
      { key: "return", from: 92, to: 96, label: "return" },
    ],
  };
}

export interface SimInput {
  scenario: Scenario;
  /** When B writes byte 8 (race scenario only). */
  write: number;
  /** The byte before B's write; B writes the other one. */
  from: Ch;
}

export interface Outcome {
  /** What the tracepoint program recorded: a byte, or a failed read with its error. */
  copy1: { ok: true; ch: Ch } | { ok: false; err: number };
  /** What getname() copied, which is what the kernel opened. */
  copy2: Ch;
  opened: Ch;
  /** The file the LSM file_open hook sees: always the opened file. */
  lsm: Ch;
  /** Where B's write fell relative to the copies (race scenario), or null. */
  phase: "before-copy-1" | "between" | "after-copy-2" | null;
  verdict: Verdict;
}

export function simulate(inp: SimInput): Outcome {
  const t = timeline(inp.scenario);
  if (inp.scenario === "fault") {
    const opened = inp.from;
    return { copy1: { ok: false, err: -EFAULT }, copy2: opened, opened, lsm: opened, phase: null, verdict: "read-failed" };
  }
  const at = (read: number): Ch => (inp.write < read ? other(inp.from) : inp.from);
  const c1 = at(t.copy1), c2 = at(t.copy2);
  const phase = inp.write < t.copy1 ? "before-copy-1" : inp.write < t.copy2 ? "between" : "after-copy-2";
  const verdict: Verdict = c1 === c2 ? "match" : c1 === "a" ? "saw-a-opened-b" : "saw-b-opened-a";
  return { copy1: { ok: true, ch: c1 }, copy2: c2, opened: c2, lsm: c2, phase, verdict };
}

// measured runs ----------------------------------------------------------------

export const CONDITIONS = ["clean", "race", "fault"] as const;
export type Condition = (typeof CONDITIONS)[number];
export const CATEGORIES: Verdict[] = ["match", "saw-a-opened-b", "saw-b-opened-a", "read-failed"];
export const RUNS = [1, 2, 3, 4, 5];

/** The four outcomes of one run, counted over calls that succeeded and have an enter event. */
export function categories(r: Row): Record<Verdict, number> {
  return { match: r.match, "saw-a-opened-b": r.saw_a_opened_b, "saw-b-opened-a": r.saw_b_opened_a, "read-failed": r.bpf_fail };
}

export const rowsOf = (c: Condition): Row[] => ROWS.filter((r) => r.mode === c).sort((x, y) => x.run - y.run);

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export interface Bar {
  cat: Verdict;
  /** Calls in this category: one run's count, or the median over runs. */
  value: number;
  /** Smallest and largest count over the runs. */
  min: number;
  max: number;
  /** Calls per run (all runs made the same number). */
  iter: number;
}

/** One bar per category for a condition: run 1 to 5, or "median" (each category's median over the 5 runs). */
export function bars(c: Condition, run: number | "median"): Bar[] {
  const rows = rowsOf(c);
  return CATEGORIES.map((cat) => {
    const vals = rows.map((r) => categories(r)[cat]);
    const value = run === "median" ? median(vals) : categories(rows.find((r) => r.run === run)!)[cat];
    return { cat, value, min: Math.min(...vals), max: Math.max(...vals), iter: rows[0].iter };
  });
}

export interface Facts {
  runs: number;
  calls: number;
  openFail: number;
  missing: number;
  raceMismatchMin: number;
  raceMismatchMax: number;
  /** Share of race mismatches that were "saw a, opened b", lowest and highest run. */
  raceAShareMin: number;
  raceAShareMax: number;
  faultEfault: number;
  faultCalls: number;
  cleanMismatch: number;
}

export function facts(): Facts {
  const race = rowsOf("race"), fault = rowsOf("fault"), clean = rowsOf("clean");
  const mis = race.map((r) => r.mismatch / r.iter);
  const ash = race.map((r) => r.saw_a_opened_b / r.mismatch);
  return {
    runs: race.length,
    calls: ROWS.reduce((a, r) => a + r.iter, 0),
    openFail: ROWS.reduce((a, r) => a + r.open_fail, 0),
    missing: ROWS.reduce((a, r) => a + r.missing, 0),
    raceMismatchMin: Math.min(...mis),
    raceMismatchMax: Math.max(...mis),
    raceAShareMin: Math.min(...ash),
    raceAShareMax: Math.max(...ash),
    faultEfault: fault.reduce((a, r) => a + r.efault, 0),
    faultCalls: fault.reduce((a, r) => a + r.iter, 0),
    cleanMismatch: clean.reduce((a, r) => a + r.mismatch, 0),
  };
}

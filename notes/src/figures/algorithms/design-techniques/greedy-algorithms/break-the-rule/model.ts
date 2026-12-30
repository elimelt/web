// Four greedy rules against the best answer, on a handful of jobs with whole
// start and end times. A rule sorts by its key and keeps every job that fits
// with those already kept. Jobs with equal keys are tried in every order, and
// the order that keeps the fewest is the one shown.

/** The day runs from 0 to HOURS. */
export const HOURS = 12;
export const MOST = 10;

/** Start and end. A job may start exactly when another ends. */
export type Job = readonly [start: number, end: number];
export type Rule = "starts" | "shortest" | "fewest" | "ends";

export const RULES: { id: Rule; name: string; key: string }[] = [
  { id: "starts", name: "earliest start", key: "when it starts" },
  { id: "shortest", name: "shortest job", key: "how long it is" },
  { id: "fewest", name: "fewest overlaps", key: "how many others it overlaps" },
  { id: "ends", name: "earliest finish", key: "when it ends" },
];

export const overlap = (a: Job, b: Job): boolean => a[0] < b[1] && b[0] < a[1];

export function keys(jobs: Job[], rule: Rule): number[] {
  return jobs.map((a, i) => {
    if (rule === "starts") return a[0];
    if (rule === "shortest") return a[1] - a[0];
    if (rule === "ends") return a[1];
    return jobs.filter((b, k) => k !== i && overlap(a, b)).length;
  });
}

const clashes = (jobs: Job[]): number[] => jobs.map((a, i) => jobs.reduce((m, b, k) => (k !== i && overlap(a, b) ? m | (1 << k) : m), 0));
const size = (mask: number): number => {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
};
const members = (mask: number, n: number): number[] => Array.from({ length: n }, (_, i) => i).filter((i) => (mask >> i) & 1);

/** The jobs a rule keeps when every tie falls as badly as it can. */
export function greedy(jobs: Job[], rule: Rule): number[] {
  const n = jobs.length;
  const clash = clashes(jobs);
  const key = keys(jobs, rule);
  const seen = new Map<number, number>();
  const go = (left: number, kept: number): number => {
    const open = members(left, n).filter((i) => !(clash[i] & kept));
    if (!open.length) return kept;
    // What is still open and what is kept decide the rest.
    const rest = open.reduce((m, i) => m | (1 << i), 0);
    const id = rest * 2 ** n + kept;
    const known = seen.get(id);
    if (known !== undefined) return known;
    const low = Math.min(...open.map((i) => key[i]));
    let worst = -1;
    for (const i of open) {
      if (key[i] !== low) continue;
      const end = go(rest & ~(1 << i), kept | (1 << i));
      if (worst < 0 || size(end) < size(worst)) worst = end;
    }
    seen.set(id, worst);
    return worst;
  };
  return members(go((1 << n) - 1, 0), n);
}

/** The best answer, found by trying every subset. Among equals, the one closest to `near`. */
export function best(jobs: Job[], near: number[] = []): number[] {
  const n = jobs.length;
  const clash = clashes(jobs);
  const like = near.reduce((m, i) => m | (1 << i), 0);
  let top = 0;
  for (let mask = 1; mask < 1 << n; mask++) {
    const by = size(mask) - size(top) || size(mask & like) - size(top & like);
    if (by <= 0) continue;
    let fits = true;
    for (let i = 0; fits && i < n; i++) if ((mask >> i) & 1 && clash[i] & mask) fits = false;
    if (fits) top = mask;
  }
  return members(top, n);
}

/** Just before `at`, or just after it. */
export interface Pin {
  at: number;
  after: boolean;
}

/** Ends first: the last moment of each kept job. Shortest first: its first and its last. */
export function pins(jobs: Job[], kept: number[], rule: Rule): Pin[] {
  if (rule !== "ends" && rule !== "shortest") return [];
  const all = kept.flatMap((i) => [...(rule === "shortest" ? [{ at: jobs[i][0], after: true }] : []), { at: jobs[i][1], after: false }]);
  return all.sort((a, b) => a.at - b.at || Number(a.after) - Number(b.after));
}

export interface View {
  jobs: Job[];
  rule: Rule;
  keys: number[];
  kept: number[];
  /** A better answer, when the rule has one to lose to. */
  better: number[];
  most: number;
  /** Moments that together touch every job, for the two rules that leave such moments behind. */
  pins: Pin[];
  /** How many jobs each rule keeps here. */
  score: Record<Rule, number>;
}

export function view(jobs: Job[], rule: Rule): View {
  const runs = Object.fromEntries(RULES.map((r) => [r.id, greedy(jobs, r.id)])) as Record<Rule, number[]>;
  const kept = runs[rule];
  const top = best(jobs, kept);
  return {
    jobs,
    rule,
    keys: keys(jobs, rule),
    kept,
    better: top.length > kept.length ? top : [],
    most: top.length,
    pins: pins(jobs, kept, rule),
    score: Object.fromEntries(RULES.map((r) => [r.id, runs[r.id].length])) as Record<Rule, number>,
  };
}

/** Where the next job goes: one hour into the last one, which lengthens a chain. */
export function next(jobs: Job[]): Job {
  const end = Math.max(1, ...jobs.map((j) => j[1]));
  return end + 1 <= HOURS ? [end - 1, end + 1] : [0, 2];
}

const clamp = (x: number, low: number, high: number): number => Math.min(high, Math.max(low, x));

export function shift([s, e]: Job, by: number): Job {
  const to = clamp(s + by, 0, HOURS - (e - s));
  return [to, to + e - s];
}

export function stretch([s, e]: Job, side: "start" | "end", by: number): Job {
  return side === "start" ? [clamp(s + by, 0, e - 1), e] : [s, clamp(e + by, s + 1, HOURS)];
}

/** "fewest 0-2 1-3" */
export function parse(state: string): { rule: Rule; jobs: Job[] } {
  const [rule, ...list] = state.split(" ");
  return { rule: RULES.find((r) => r.id === rule)!.id, jobs: list.map((j) => j.split("-").map(Number) as unknown as Job) };
}

/** What the figure opens on: a chain of seven and one long job, where only the earliest finish keeps the most. */
export const OPENING = "fewest 0-4 0-2 1-4 3-5 4-7 6-8 7-9 8-10";
/** What it opens on where it draws pins. */
export const PINNED = "ends 0-6 4-5 3-10 5-7 8-12 9-11";
/** The rules whose pins touch every job. */
export const PINNING: Rule[] = ["ends", "shortest"];

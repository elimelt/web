// A cgroup with a limit and three processes: what the group is charged, and
// whom Linux 7.4 kills when the charge can't be brought under the limit.
// mm/memcontrol.c try_charge_memcg(), mm/oom_kill.c oom_badness().

export const KINDS = ["own", "shm", "map", "disk", "pipe"] as const;
export type Kind = (typeof KINDS)[number];
export const NAMES = ["server", "helper", "job"] as const;
export type Name = (typeof NAMES)[number];

export interface Case {
  /** what job keeps asking for */
  kind: Kind;
  /** MB of their own that server and helper hold */
  mb: [number, number];
  adj: [number, number, number];
  /** memory.oom.group */
  group: boolean;
}

export const LIMIT = 256;
/** One point of oom_score_adj: a thousandth of the limit, in whole pages of 4 KB. */
export const POINT = Math.floor((LIMIT * 256) / 1000) / 256;
/** Every process has a little more than its data: program, stack, page tables. */
const BASE = 0.5;
/** Charged for the group itself and its three processes. */
const REST = 0.46;
const TABLES = 1 / 512;
/** A pipe that holds 1 MB also needs its list of pages. */
const PIPE = 1.0195;

export interface Moment {
  alive: boolean[];
  /** MB the group is charged because of each process, dead or alive */
  charged: number[];
  /** MB counted for each process, before oom_score_adj */
  counted: number[];
  /** the same with oom_score_adj, which is what the kernel compares; null: exempt */
  score: (number | null)[];
  /** whole MB that job has been given so far */
  got: number;
  /** who dies now, first the one that was chosen */
  dies: number[];
}
export type End = "job dead" | "through" | "refused" | "stuck";
export interface Outcome { moments: Moment[]; end: End; after: Moment }

export function run(c: Case): Outcome {
  const alive = [true, true, true];
  const moments: Moment[] = [];
  /** MB that job has, down to the last page */
  let has = 0;
  const cost = c.kind === "pipe" ? PIPE : c.kind === "own" || c.kind === "map" ? 1 + TABLES : 1;
  const stays = c.kind === "shm" || c.kind === "map";
  const look = (dies: number[]): Moment => {
    const mine = alive[2] || stays ? has * cost : 0;
    const charged = [alive[0] ? c.mb[0] * (1 + TABLES) : 0, alive[1] ? c.mb[1] * (1 + TABLES) : 0, mine];
    const visible = c.kind === "own" || c.kind === "map" ? has * cost : 0;
    const counted = [c.mb[0] * (1 + TABLES) + BASE, c.mb[1] * (1 + TABLES) + BASE, visible + BASE].map((v, i) => (alive[i] ? v : 0));
    const score = counted.map((v, i) => (alive[i] && c.adj[i] > -1000 ? v + c.adj[i] * POINT : null));
    return { alive: [...alive], charged, counted, score, got: Math.floor(has), dies };
  };
  const others = () => c.mb.reduce((s, v, i) => s + (alive[i] ? v * (1 + TABLES) : 0), 0);

  if (c.kind === "disk") {
    // Clean file pages are dropped as fast as new ones come in.
    has = LIMIT - REST - others();
    return { moments, end: "through", after: look([]) };
  }
  for (;;) {
    has = Math.max(has, (LIMIT - REST - others()) / cost);
    const m = look([]);
    let victim = -1;
    m.score.forEach((s, i) => {
      if (s !== null && (victim < 0 || s >= m.score[victim]!)) victim = i;
    });
    if (victim < 0) return { moments, end: c.kind === "own" || c.kind === "map" ? "stuck" : "refused", after: m };
    m.dies = [victim, ...(c.group ? [0, 1, 2].filter((i) => i !== victim && m.score[i] !== null) : [])];
    moments.push(m);
    for (const i of m.dies) alive[i] = false;
    if (!alive[2]) return { moments, end: "job dead", after: look([]) };
  }
}

/** How far apart the two highest scores were at the closest of the decisions, in MB. */
export function closest(o: Outcome): number {
  return Math.min(
    Infinity,
    ...o.moments.map((m) => {
      const [a, b] = m.score.filter((s): s is number => s !== null).sort((x, y) => y - x);
      return b === undefined ? Infinity : a - b;
    }),
  );
}
export const order = (o: Outcome): Name[] => o.moments.flatMap((m) => m.dies.map((i) => NAMES[i]));

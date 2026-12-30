// Four GPUs, one stage each, eight microbatches. Whenever a GPU is free it
// takes the first job on its list of preferences that is ready to run.
// Every job takes one unit of time, a whole backward pass takes two, and
// messages take none.

export const GPUS = 4;
export const MICROBATCHES = 8;

/** F forward pass, I input gradient, W weight gradient, B both gradients in one go. */
export type Job = "F" | "I" | "W" | "B";
export interface Op { gpu: number; job: Job; mb: number; start: number; end: number }
/** held: the most microbatches a GPU had at once, from the start of the forward pass to the end of the weight gradient. */
export interface Run { ops: Op[]; end: number; held: number[] }

export const LENGTH: Record<Job, number> = { F: 1, I: 1, W: 1, B: 2 };
/** No schedule with one stage per GPU is shorter: the last GPU waits for GPUS - 1 forward passes, then has all its own work to do. */
export const FLOOR = GPUS - 1 + MICROBATCHES * 3;

/** Whether the job of this microbatch has all it needs from other jobs. */
function ready(ended: Map<string, number>, job: Job, gpu: number, mb: number, now: number): boolean {
  const done = (j: Job, g: number) => (ended.get(`${j}${g}.${mb}`) ?? Infinity) <= now;
  if (job === "F") return gpu === 0 || done("F", gpu - 1);
  if (job === "W") return done("I", gpu);
  return done("F", gpu) && (gpu === GPUS - 1 || done(job, gpu + 1));
}

/** pick(gpu, count) lists what this GPU would take now, best first; count is how many of each job it has begun. */
function simulate(pick: (gpu: number, count: Record<Job, number>) => Job[]): Run {
  const ops: Op[] = [];
  const ended = new Map<string, number>();
  const count = Array.from({ length: GPUS }, () => ({ F: 0, I: 0, W: 0, B: 0 }));
  const free = Array<number>(GPUS).fill(0);
  const held = Array<number>(GPUS).fill(0);
  const left = () => count.some((c) => c.W + c.B < MICROBATCHES);
  for (let now = 0; left() && now < 200; now++) {
    for (let gpu = 0; gpu < GPUS; gpu++) {
      if (free[gpu] > now) continue;
      const c = count[gpu];
      const job = pick(gpu, c).find((j) => c[j] < MICROBATCHES && ready(ended, j, gpu, c[j], now));
      if (!job) continue;
      const end = now + LENGTH[job];
      ops.push({ gpu, job, mb: c[job], start: now, end });
      ended.set(`${job}${gpu}.${c[job]}`, end);
      free[gpu] = end;
      c[job]++;
      held[gpu] = Math.max(held[gpu], c.F - c.W - c.B);
    }
  }
  return { ops, end: Math.max(...ops.map((o) => o.end)), held };
}

/** order: three letters, best first. limit: a GPU that holds this many microbatches starts no forward pass. */
export const byRule = (order: string, limit: number): Run =>
  simulate((_, c) => ([...order] as Job[]).filter((j) => j !== "F" || c.F - c.W < limit));

/** 1F1B: whole backward passes first, and the GPU at distance d from the end holds at most d microbatches. */
export const oneForwardOneBackward = (): Run =>
  simulate((gpu, c) => (c.F - c.B < GPUS - gpu ? ["B", "F"] : ["B"]));

/** ZB-H1's list of jobs for one GPU, worked out in advance: GPU k (from 0) stays k weight gradients behind. */
export function zbH1Jobs(gpu: number): [Job, number][] {
  const jobs: [Job, number][] = [];
  let f = 0;
  let w = 0;
  while (f < GPUS - gpu) jobs.push(["F", f++]);
  for (let i = 0; i < MICROBATCHES; i++) {
    jobs.push(["I", i]);
    if (i - w >= gpu) jobs.push(["W", w++]);
    if (f < MICROBATCHES) jobs.push(["F", f++]);
  }
  while (w < MICROBATCHES) jobs.push(["W", w++]);
  return jobs;
}

export function zbH1(): Run {
  const lists = Array.from({ length: GPUS }, (_, g) => zbH1Jobs(g));
  return simulate((gpu, c) => {
    const next = lists[gpu][c.F + c.I + c.W];
    return next ? [next[0]] : [];
  });
}

/** Share of the step a GPU spends idle. Every GPU has the same work, so it is the same for all. */
export const idle = (run: Run): number => 1 - (MICROBATCHES * 3) / run.end;

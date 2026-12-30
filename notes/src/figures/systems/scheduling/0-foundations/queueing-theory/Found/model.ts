// Ten jobs of half a second in ten seconds, repeated without end. For any
// choice of arrival times: when each job starts, what it finds ahead of it,
// and the average amount of work a clock would find.

export const PERIOD = 10;
export const SIZE = 0.5;

export interface Job { at: number; start: number; found: number }

export function serve(times: readonly number[]): { jobs: Job[]; wait: number; clock: number } {
  const order = times.map((at, i) => ({ at, i })).sort((a, b) => a.at - b.at || a.i - b.i);
  const jobs: Job[] = new Array(times.length);
  let free = -Infinity;
  // At half load the work of one period is gone within the next, so the second pass is the steady state.
  for (let pass = 0; pass < 2; pass++) {
    for (const { at, i } of order) {
      const start = Math.max(at, free);
      jobs[i] = { at, start, found: start - at };
      free = start + SIZE;
    }
    free -= PERIOD;
  }
  // Each job adds its size to the work present while it waits, and a triangle while it is served.
  const area = jobs.reduce((sum, j) => sum + j.found * SIZE + (SIZE * SIZE) / 2, 0);
  return { jobs, wait: jobs.reduce((sum, j) => sum + j.found, 0) / jobs.length, clock: area / PERIOD };
}

export const STATES: Record<string, number[]> = {
  random: [0.6, 2.1, 2.3, 2.45, 2.8, 5.2, 6.6, 6.75, 8.3, 8.9],
  even: Array.from({ length: 10 }, (_, i) => i + 0.25),
  together: Array(10).fill(1),
};

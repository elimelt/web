// One DRAM bank that keeps its last row open. Times in ns are the shortest a
// Micron DDR5-5600 part allows (speed grade -56B: tRP, tRCD and tAA).
export const TIMES = { close: 16, open: 16, read: 16 } as const;
export type Step = keyof typeof TIMES;

export const ROWS = 6;
export const COLUMNS = 8;
/** The chase's time per load, which is the scale of the bars. */
export const CHASE = 97.4;

export interface Load { row: number; column: number; steps: Step[] }

export function steps(openRow: number | null, row: number): Step[] {
  if (openRow === row) return ["read"];
  return openRow === null ? ["open", "read"] : ["close", "open", "read"];
}

/** Every load in turn, from an idle bank. */
export function run(asked: [number, number][]): Load[] {
  let open: number | null = null;
  return asked.map(([row, column]) => {
    const load = { row, column, steps: steps(open, row) };
    open = row;
    return load;
  });
}

export const ns = (l: Load): number => l.steps.reduce((sum, s) => sum + TIMES[s], 0);

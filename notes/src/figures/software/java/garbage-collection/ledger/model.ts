// Where each collector's 20 thread-seconds went, from the summaries of the
// recorded runs: two request threads for ten seconds, mean of three runs.

export interface Run {
  collector: string;
  heap_mb: number;
  closed: { rps: number; pause_total_ms: number; pacing_ms: number; stall_total_ms: number; gc_cpu_s: number };
}

export interface Row {
  name: string;
  krps: number;
  stopped: number;
  waiting: number;
  cpu: number;
}

export const HEAPS = [300, 600, 1200];
export const TOTAL = 20;
const NAMES: [string, string][] = [["serial", "Serial"], ["parallel", "Parallel"], ["g1", "G1"], ["zgen", "ZGC"], ["shen", "Shenandoah"]];

export function rows(runs: Run[], heap: number): Row[] {
  return NAMES.map(([key, name]) => {
    const mine = runs.filter((r) => r.collector === key && r.heap_mb === heap).map((r) => r.closed);
    const mean = (f: (c: Run["closed"]) => number): number => mine.reduce((a, c) => a + f(c), 0) / mine.length;
    return {
      name,
      krps: mean((c) => c.rps) / 1000,
      stopped: (2 * mean((c) => c.pause_total_ms)) / 1000,
      waiting: mean((c) => c.pacing_ms + c.stall_total_ms) / 1000,
      cpu: mean((c) => c.gc_cpu_s),
    };
  });
}

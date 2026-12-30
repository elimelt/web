// The 26 recorded times, in microseconds for a whole loop. The test reads them
// from the log again.

export type Design = "inline" | "atomic";

export interface Run {
  name: string;
  detail: string;
  calls: number;
  /** One loop time for each thread. */
  inline: number[];
  atomic: number[];
}

export const RUNS: Run[] = [
  { name: "One thread", detail: "one loop each", calls: 10_000_000, inline: [201363], atomic: [133314] },
  {
    name: "Four threads",
    detail: "both in one JVM",
    calls: 2_500_000,
    inline: [342431, 368308, 368001, 385776],
    atomic: [339159, 360859, 348844, 375313],
  },
  {
    name: "Four threads",
    detail: "one JVM, order swapped",
    calls: 2_500_000,
    inline: [455870, 491346, 483745, 475941],
    atomic: [494816, 481862, 491883, 492075],
  },
  {
    name: "Four threads",
    detail: "a JVM for each design",
    calls: 2_500_000,
    inline: [397600, 398064, 392855, 419996],
    atomic: [372321, 387558, 402434, 407174],
  },
];

/** Microseconds for one call, by thread. */
export const perCall = (run: Run, design: Design): number[] => run[design].map((t) => t / run.calls);

export const mean = (of: number[]): number => of.reduce((a, b) => a + b, 0) / of.length;

/** How much more time a call took in the inline version; negative if it took less. */
export const gap = (run: Run): number => mean(run.inline) / mean(run.atomic) - 1;

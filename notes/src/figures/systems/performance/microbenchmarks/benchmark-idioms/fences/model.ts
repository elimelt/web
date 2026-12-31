// Two readings of the time stamp counter around a piece of work, with an lfence
// in any of three places. The differences are measured (fences.c, times.txt);
// where the work lies in time follows from what each fence waits for.

export type Fences = { a: boolean; b: boolean; c: boolean };
export const NAMES = ["a", "b", "c"] as const;

/** Counter ticks. 40 and 30 multiplications of 3 cycles, at 1.214 cycles a tick. */
export const EARLIER = 99;
export const WORK = 74;

export const key = (f: Fences): string => NAMES.map((n) => (f[n] ? n : "-")).join("");

/** Median difference between the two readings, and the same without the timed work. */
export const MEASURED: Record<string, readonly [number, number]> = {
  "---": [101, 101],
  "a--": [28, 28],
  "-b-": [108, 108],
  "ab-": [41, 37],
  "--c": [112, 110],
  "a-c": [93, 37],
  "-bc": [187, 114],
  abc: [118, 41],
};

export const difference = (f: Fences): number => MEASURED[key(f)][0];
export const overhead = MEASURED.abc[1];

/** From the start of a reading until its value is taken. */
const READING = 20;
const FENCE = 10;

export interface Times {
  earlier: [number, number];
  work: [number, number];
  /** When each reading takes its value. */
  t0: number;
  t1: number;
  /** From when each fence holds back what follows it, until it lets it go. */
  waits: Partial<Record<(typeof NAMES)[number], [number, number]>>;
}

export function times(f: Fences): Times {
  const waits: Times["waits"] = {};
  let free = 0; // the first moment at which the next instruction may start
  if (f.a) free = (waits.a = [0, EARLIER])[1];
  const t0 = free + READING;
  if (f.b) free = (waits.b = [free, Math.max(EARLIER, t0) + FENCE])[1];
  const work: [number, number] = [free, free + WORK];
  if (f.c) waits.c = [free, Math.max(EARLIER, t0, work[1])];
  return { earlier: [0, EARLIER], work, t0, t1: t0 + difference(f), waits };
}

export function verdict(f: Fences): string {
  switch (key(f)) {
    case "---": return "The first reading is taken during the earlier work, and the second after it. The timed work overlaps the earlier work and adds nothing.";
    case "a--": return "The second reading is taken while the timed work is still running.";
    case "-b-": return "The difference covers the end of the earlier work, and the second reading doesn’t wait for the timed work.";
    case "ab-": return "The second reading is taken while the timed work is still running.";
    case "--c": return "Both chains run at the same time, so the difference is the length of the longer one, which is the earlier work.";
    case "a-c": return "The timed work starts before the first reading has been taken, so its first ticks are missing.";
    case "-bc": return "The first reading is taken during the earlier work, so the difference covers both chains.";
    default: return `Only the timed work lies between the readings. Without it the difference is ${overhead}, which leaves ${difference(f) - overhead} for the work.`;
  }
}

// One interrupt in one zeroing loop, a page of eight 16-byte blocks. The
// driver's copy goes through xmm0, as in rtz.c, and a fix decides who puts
// the register back. No DOM here: the test runs this against the recording.

export type Fix = "none" | "reload" | "block" | "driver" | "entry";
export type Step = "zero" | "store" | "next" | "loop";

export const FIXES: Fix[] = ["none", "reload", "block", "driver", "entry"];
export const BLOCKS = 8;
export const PASS = 3;
export const ZERO = "\0".repeat(16);
export const PACKET = "network packet payload, 32 bytes";
export const LAST = PACKET.slice(16);

/** Places in the loop where an interrupt can land: before each of these. */
export const steps = (fix: Fix): Step[] => (fix === "reload" ? ["zero", "store", "next", "loop"] : ["store", "next", "loop"]);

/** Sums of three recorded runs, 10,000 interrupts each: see counts.jsonl. */
export const RUNS = 30_000;
export const RECORDED: Record<Fix, { landed: number[]; pages: number; sums: number }> = {
  none: { landed: [3255, 6917, 255], pages: 10_425, sums: 29_398 },
  reload: { landed: [1358, 168, 9473, 5], pages: 168, sums: 29_015 },
  block: { landed: [0, 0, 0], pages: 0, sums: 28_995 },
  driver: { landed: [3347, 6811, 239], pages: 0, sums: 0 },
  entry: { landed: [3394, 6812, 237], pages: 0, sums: 0 },
};

export interface Outcome {
  page: string[];
  /** What xmm0 holds when the driver has copied, when the loop goes on, and at its next store. */
  copied: string;
  back: string;
  stored: string;
  /** The first block written after the interrupt, or null if it waited for the end. */
  resumes: number | null;
}

export function run(fix: Fix, at: Step): Outcome {
  const page: string[] = [];
  let xmm0 = ZERO;
  let copied = ZERO;
  let back = ZERO;
  let stored: string | null = null;
  let resumes: number | null = null;
  let waiting = false;

  const interrupt = () => {
    const saved = xmm0;
    for (let i = 0; i < PACKET.length; i += 16) xmm0 = PACKET.slice(i, i + 16);
    copied = xmm0;
    if (fix === "driver" || fix === "entry") xmm0 = saved;
    back = xmm0;
  };

  let done = false;
  for (let pass = 0; pass < BLOCKS; pass++) {
    for (const step of steps(fix)) {
      if (pass === PASS && step === at) {
        if (fix === "block") waiting = true;
        else {
          interrupt();
          done = true;
        }
      }
      if (step === "zero") xmm0 = ZERO;
      if (step === "store") {
        page.push(xmm0);
        if (done && resumes === null) {
          resumes = pass;
          stored = xmm0;
        }
      }
    }
  }
  if (waiting) interrupt();
  return { page, copied, back, stored: stored ?? ZERO, resumes };
}

export const dirty = (o: Outcome): number[] => o.page.flatMap((b, i) => (b === ZERO ? [] : [i]));

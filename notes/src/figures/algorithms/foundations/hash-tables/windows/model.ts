// A stretch of a SwissTable, seven eighths full, and Abseil's rule for what
// an erase leaves behind.

export const WIDTH = 16;

/** True where a slot is taken, by a key or by a mark. */
export type Strip = boolean[];

export const STRIP: Strip = [..." #### ########## ################## ### "].map((c) => c === "#");

/** The unbroken run of taken slots around a taken one, as first and last slot. */
export function run(strip: Strip, slot: number): [number, number] {
  let [a, b] = [slot, slot];
  while (strip[a - 1]) a--;
  while (strip[b + 1]) b++;
  return [a, b];
}

/** The lengths of the runs of taken slots, with a 0 for each blank between. */
export function runs(strip: Strip): number[] {
  const out: number[] = [];
  for (let i = 0; i < strip.length; i++) {
    if (!strip[i]) out.push(0);
    else if (strip[i - 1]) out[out.length - 1]++;
    else out.push(1);
  }
  return out;
}

/** Whether an erased slot may be blank again, rather than marked. */
export function mayBeBlank(strip: Strip, slot: number): boolean {
  const [a, b] = run(strip, slot);
  return b - a + 1 < WIDTH;
}

/** First slot of the window over `slot` that has the fewest blanks, as central as can be. */
export function fullest(strip: Strip, slot: number): number {
  const blanks = (at: number) => strip.slice(at, at + WIDTH).filter((t) => !t).length;
  const off = (at: number) => Math.abs(at + (WIDTH - 1) / 2 - slot);
  const starts = Array.from({ length: WIDTH }, (_, k) => slot - k).filter((at) => at >= 0 && at + WIDTH <= strip.length);
  return starts.reduce((best, at) => (blanks(at) < blanks(best) || (blanks(at) === blanks(best) && off(at) < off(best)) ? at : best));
}

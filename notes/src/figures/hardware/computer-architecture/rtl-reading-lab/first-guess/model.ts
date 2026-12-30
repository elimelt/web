// CVA6's branch history entry, bht.sv lines 81-125: a valid bit and a counter
// that moves one step a branch and stops at 0 and 3.

export interface Trip {
  trip: number;
  valid: boolean;
  counter: number;
  guess: boolean;
  taken: boolean;
}

export const RESET = { valid: false, counter: 0 };
export const FLUSH = { valid: false, counter: 2 };

export const step = (counter: number, taken: boolean) => (taken ? Math.min(3, counter + 1) : Math.max(0, counter - 1));

/** A loop of `trips` run `times` times: its branch is taken on every trip but the last. */
export function run(start: { valid: boolean; counter: number }, trips = 8, times = 2): Trip[] {
  let { valid, counter } = start;
  return Array.from({ length: trips * times }, (_, i) => {
    const taken = i % trips !== trips - 1;
    // Without a valid entry the sign of the offset decides, and a loop jumps back.
    const now = { trip: i + 1, valid, counter, guess: valid ? counter >= 2 : true, taken };
    counter = step(counter, taken);
    valid = true;
    return now;
  });
}

export const wrong = (t: Trip) => t.guess !== t.taken;

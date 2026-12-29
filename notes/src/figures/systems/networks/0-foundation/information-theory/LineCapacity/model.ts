// Shannon's capacity of a line with random noise, split into its two factors:
// how many values a second, and how many bits each of them can hold.

/** The telephone line of the text: 3,000 Hz, signal 1,000 times the noise. */
export const WIDTH = 3000;
export const RATIO = 1000;
/** The steps on offer, for the power and for the width. */
export const STEPS = [1, 2, 4, 8];

export interface Line {
  values: number; // a second
  ratio: number; // signal power over noise power
  levels: number; // that can be told apart
  each: number; // bits in one value
  rate: number; // bits a second
}

/** The line after its power and its width are multiplied. Noise power grows with the width. */
export function line(power: number, width: number): Line {
  const values = 2 * WIDTH * width, ratio = (RATIO * power) / width;
  const levels = Math.sqrt(1 + ratio), each = Math.log2(levels);
  return { values, ratio, levels, each, rate: values * each };
}

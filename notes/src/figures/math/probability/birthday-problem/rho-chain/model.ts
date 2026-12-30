// The chain that collide.py walks, with names cut to a few digits: each name is
// the content of the next file.

import { createHash } from "node:crypto";

/** The name Git gives a file with this content, cut short. */
export const name = (text: string, digits: number): string => createHash("sha1").update(`blob ${text.length}\0${text}`).digest("hex").slice(0, digits);

export interface Chain {
  /** The start, then every name up to the first repeat. */
  names: string[];
  /** Where in `names` the loop begins. */
  entrance: number;
  /** Where in `names` the two walkers first meet. */
  meeting: number;
}

export function chain(start: string, digits: number): Chain {
  const names = [start];
  let next = name(start, digits);
  while (!names.includes(next)) {
    names.push(next);
    next = name(next, digits);
  }
  let slow = name(start, digits);
  let fast = name(slow, digits);
  while (slow !== fast) {
    slow = name(slow, digits);
    fast = name(name(fast, digits), digits);
  }
  return { names, entrance: names.indexOf(next), meeting: names.indexOf(slow) };
}

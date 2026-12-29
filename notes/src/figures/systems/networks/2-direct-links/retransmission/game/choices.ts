// The configurations each copy of the game offers, and for those that hold, how many
// situations a reader can reach. The test counts them again.

import { config } from "./model.ts";
import type { Choice } from "./render.ts";

const NUMBERS = 4;
const SEARCHED: Record<string, number> = { "1,1": 4888, "2,1": 15408, "3,1": 31011, "1,2": 4888, "2,2": 26115, "1,3": 4888 };

export const single: Choice[] = [
  { label: "No numbers", config: config(1) },
  { label: "Numbers on frames", config: config(2, 1, 1, { ackNumbers: false }) },
  { label: "On frames and ACKs", config: config(2), states: 4888 },
];

export const windows: Choice[] = [1, 2, 3, 4].flatMap((receive) =>
  [1, 2, 3, 4].map((send) => ({ label: `${send},${receive}`, config: config(NUMBERS, send, receive), states: SEARCHED[`${send},${receive}`] })),
);

export const overtaking: Choice[] = [2, 3, 4].map((n) => ({ label: `${n} numbers`, config: config(n, 1, 1, { overtake: true }) }));

export const SETS = { single, windows, overtaking };
export type SetName = keyof typeof SETS;
/** Which one each copy opens on. */
export const OPENS: Record<SetName, number> = { single: 1, windows: 3, overtaking: 0 };

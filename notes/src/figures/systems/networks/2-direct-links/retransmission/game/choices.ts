// The configurations each copy of the figure offers, and for those without errors, how
// many states can be reached. The test counts them again.

import { config, type Move } from "./model.ts";
import type { Choice } from "./render.ts";

const NUMBERS = 4;
const SEARCHED: Record<string, number> = { "1,1": 4888, "2,1": 15408, "3,1": 31011, "1,2": 4888, "2,2": 26115, "1,3": 4888 };

export const single: Choice[] = [
  { label: "Numbers on frames", config: config(2, 1, 1, { ackNumbers: false }) },
  { label: "On frames and ACKs", config: config(2), states: 4888 },
];

export const windows: Choice[] = [1, 2, 3, 4].flatMap((receive) =>
  [1, 2, 3, 4].map((send) => ({ label: `${send},${receive}`, config: config(NUMBERS, send, receive), states: SEARCHED[`${send},${receive}`] })),
);

export const overtaking: Choice[] = [{ label: "2 numbers", config: config(2, 1, 1, { overtake: true }) }];

export const SETS = { single, windows, overtaking };
export type SetName = keyof typeof SETS;
/** Which one each copy opens on, and the moves already made: each opens on the error that the text describes. */
export const OPENS: Record<SetName, { at: number; line: Move[] }> = {
  single: { at: 0, line: ["frame", "timer", "frame", "ack", "lose frame", "ack"] },
  windows: { at: 6, line: ["frame", "frame", "frame", "timer", "frame"] },
  overtaking: { at: 0, line: ["frame", "timer", "ack", "hold frame", "frame", "frame"] },
};

// What a miss costs. In every contention slot nobody, one or several stations
// send. The three protocols see the same luck and differ only in how long a
// silent slot and a collision last. Lengths are in slots of 512 bits, the
// slot of 10 Mb/s Ethernet, 51.2 microseconds.

import { mulberry32 } from "../AlohaChannel/model.ts";

export const WINDOW = 240;
export const SENDING = [0.125, 0.25, 0.33, 0.5, 0.75, 1, 1.5, 2, 3, 4];
export const BYTES = [64, 128, 256, 512, 1024, 1518];

export type Kind = "aloha" | "csma" | "cd";
export const KINDS: Kind[] = ["aloha", "csma", "cd"];

/** Channel time of a frame with its 8-byte preamble and 12-byte gap. */
export const frameSlots = (bytes: number): number => (bytes + 20) / 64;

export const silence = (k: Kind, frame: number): number => (k === "aloha" ? frame : 1);
export const collision = (k: Kind, frame: number): number => (k === "cd" ? 1 : frame);

/** Chance of nobody, one, or several senders when many stations send g on average. */
export const odds = (g: number): [number, number, number] => {
  const none = Math.exp(-g);
  return [none, g * none, 1 - none - g * none];
};

/** Long-run share of channel time spent on frames that get through. */
export function share(k: Kind, g: number, frame: number): number {
  const [none, one, many] = odds(g);
  return (one * frame) / (none * silence(k, frame) + one * frame + many * collision(k, frame));
}

export interface Piece {
  from: number;
  to: number;
  sound: 0 | 1 | 2;
}

/** The same draws for every protocol and setting, laid out until the window is full. */
export function timeline(k: Kind, g: number, frame: number, seed: number): Piece[] {
  const rand = mulberry32(seed);
  const [none, one] = odds(g);
  const out: Piece[] = [];
  for (let t = 0; t < WINDOW; ) {
    const u = rand();
    const sound = u < none ? 0 : u < none + one ? 1 : 2;
    const to = t + (sound === 0 ? silence(k, frame) : sound === 1 ? frame : collision(k, frame));
    out.push({ from: t, to: Math.min(WINDOW, to), sound });
    t = to;
  }
  return out;
}

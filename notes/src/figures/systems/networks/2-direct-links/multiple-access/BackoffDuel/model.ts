// Two Ethernet stations that always have a 64-byte frame to send, from their
// first collision on. Times are in slots of 512 bits. After a collision each
// draws a wait; the shorter one sends frame after frame until the other's wait
// has run out, and then both send at once again. No DOM here.

import { mulberry32 } from "../AlohaChannel/model.ts";

/** Channel time of a 64-byte frame with its preamble and gap. */
export const FRAME = 84 / 64;
/** Two starts closer than this collide: half a slot, one way along the cable. */
export const REACH = 0.5;
export const LIMIT = 16;
export const CAP = 10;

export interface Round {
  /** How many waits each station drew from, and what it drew. */
  range: [number, number];
  wait: [number, number];
  /** Who sent until the next collision, and how many frames; nobody after equal draws. */
  winner: 0 | 1 | null;
  frames: number;
}

export interface Duel {
  rounds: Round[];
  sent: [number, number];
  /** The station whose frame collided for the 16th time and was thrown away. */
  dropped: 0 | 1 | null;
}

/** Plays until a frame is thrown away, or for so many collisions. */
export function duel(seed: number, most = LIMIT): Duel {
  const rand = mulberry32(seed);
  const tries: [number, number] = [0, 0];
  const sent: [number, number] = [0, 0];
  const rounds: Round[] = [];
  while (rounds.length < most) {
    tries[0]++;
    tries[1]++;
    const out = tries.findIndex((t) => t >= LIMIT);
    if (out >= 0) return { rounds, sent, dropped: out as 0 | 1 };
    const range = tries.map((t) => 2 ** Math.min(t, CAP)) as [number, number];
    const wait = range.map((r) => Math.floor(rand() * r)) as [number, number];
    const gap = Math.abs(wait[0] - wait[1]);
    if (gap === 0) {
      rounds.push({ range, wait, winner: null, frames: 0 });
      continue;
    }
    const winner = wait[0] < wait[1] ? 0 : 1;
    const frames = Math.max(1, Math.floor((gap - REACH) / FRAME) + 1);
    sent[winner] += frames;
    tries[winner] = 0;
    rounds.push({ range, wait, winner, frames });
  }
  return { rounds, sent, dropped: null };
}

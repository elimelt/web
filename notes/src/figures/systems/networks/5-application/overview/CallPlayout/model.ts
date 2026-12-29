// Recorded one-way delays of 48 audio packets, one of them lost, when each
// reached the listener's machine, and which of them the program has when the listener's player needs them.

import data from "../../../../../../../content/systems/networks/5-application/overview-experiments/recorded.json" with { type: "json" };

export type Proto = "tcp" | "udp";
export const RTTS = [20, 100, 180];
export const EVERY: number = data.every_ms;
export const LOST: number = data.lost;
/** The stretch of the call that is drawn. Nothing happens outside it. */
export const FIRST = 10;
export const SHOWN = 32;
export const SLOWEST = 340;

/** One-way delay of each packet in ms, null if it never came. */
export function delays(rtt: number, proto: Proto): (number | null)[] {
  const run = data.median.find((r) => r.rtt === rtt && r.proto === proto);
  if (!run) throw new Error(`no recording of ${proto} at ${rtt} ms`);
  return run.delay;
}

/** When each packet reached the listener's machine, in ms after it was sent, null if it never did. */
export function arrivals(rtt: number, proto: Proto): (number | null)[] {
  return data.median.find((r) => r.rtt === rtt && r.proto === proto)!.arrived;
}

/** Reached the machine on time, but the kernel kept it from the program. */
export function heldBack(rtt: number, proto: Proto, i: number): boolean {
  const [came, read] = [arrivals(rtt, proto)[i], delays(rtt, proto)[i]];
  return came !== null && read !== null && read - came > 5;
}

/** A packet is heard if it has come by the time it is due, `wait` ms after it was sent. */
export const heard = (delay: number | null, wait: number): boolean => delay !== null && delay <= wait;

export const missed = (rtt: number, proto: Proto, wait: number): number => delays(rtt, proto).filter((d) => !heard(d, wait)).length;

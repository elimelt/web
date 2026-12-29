// Core 1 has an old copy of data. Core 0 writes data, then flag. How long
// the invalidation of data travels is the reader's to choose; everything else
// takes the times below. One access at a time on each core, in order.

export const MESSAGE = 2; // any other message
export const GAP = 1; // from the end of one access to the start of the next
export const SLOWEST = 7;

export interface Run {
  /** Core 0 sends the invalidation of data. */
  sent: number;
  /** It lands, and core 1's old copy is gone. */
  lands: number;
  /** The ack is back at core 0, if core 0 waits for it. */
  acked: number | null;
  writesData: number;
  writesFlag: number;
  /** Core 1 has flag = 1 in hand. */
  readsFlag: number;
  /** Core 1 loads data: from its old copy, or by asking core 0. */
  loadsData: number;
  readsData: number;
  got: 0 | 1;
}

export function play(travel: number, waits: boolean): Run {
  const sent = 1;
  const lands = sent + travel;
  const acked = waits ? lands + MESSAGE : null;
  const writesData = acked ?? sent;
  const writesFlag = writesData + GAP;
  // Core 1 has been asking for flag; the answer leaves as soon as flag is written.
  const readsFlag = writesFlag + MESSAGE;
  const loadsData = readsFlag + GAP;
  const old = lands > loadsData;
  return { sent, lands, acked, writesData, writesFlag, readsFlag, loadsData, readsData: old ? loadsData : loadsData + 2 * MESSAGE, got: old ? 0 : 1 };
}

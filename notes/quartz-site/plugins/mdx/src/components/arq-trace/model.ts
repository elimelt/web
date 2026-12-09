// Slot model of sliding-window ARQ on one link, with no DOM access.
//
// Time is counted in frame transmission times (slots). The sender starts at
// most one frame per slot. A frame started in slot s is fully received at
// s + 1 + a, and the receiver's ACK (negligible length, never lost) reaches the
// sender at s + 1 + 2a. A transmission's timer fires at s + 1 + T_o.
//
// Loss uses common random numbers: the k-th transmission of frame seq is lost
// when lossU(seed, seq, k) < p, so Go-Back-N and Selective Repeat face the same
// channel. At each integer time the model processes, in order: frames reaching
// the receiver, ACKs reaching the sender, expired timers, and the choice of
// what to send in the slot that starts then.
//
// The independent reference is retransmission-experiments/arq_model.py beside
// the note (a heap-based implementation of the same rules); the UDP harness
// there runs both protocols over real sockets.

export type Proto = "gbn" | "sr";
/** "flight": not yet received at the end of the run. */
export type Outcome = "lost" | "new" | "discard" | "dup" | "flight";

export interface Send {
  t: number;
  seq: number;
  k: number;
  outcome: Outcome;
}

export interface Params {
  proto: Proto;
  W: number;
  a: number;
  p: number;
  seed: number;
  /** Slots after the end of a transmission before its timer fires. Default 2a. */
  timeout?: number;
}

export interface Run {
  sends: Send[];
  /** Time of each in-order delivery at the receiver (frame i at deliveredAt[i]). */
  deliveredAt: number[];
  /** Sender's window base (oldest unacknowledged frame) during slot t. */
  baseAt: number[];
}

const fmix32 = (h0: number): number => {
  let h = h0 >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
};

/** Uniform in [0, 1) for the k-th transmission of frame seq. */
export function lossU(seed: number, seq: number, k: number): number {
  let h = fmix32(Math.imul(seed, 0x9e3779b1));
  h = fmix32(h ^ Math.imul(seq, 0x85ebca77));
  h = fmix32(h ^ ((Math.imul(k, 0xc2b2ae3d) + 0x27d4eb2f) >>> 0));
  return h / 4294967296;
}

export const timeoutOf = (P: Params): number => P.timeout ?? 2 * P.a;

/** Run `horizon` slots; frames numbered 0 .. frames - 1 (unbounded by default). */
export function simulate(P: Params, horizon: number, frames = Infinity): Run {
  const { proto, W, a, p, seed } = P;
  const To = timeoutOf(P);
  const sends: Send[] = [];
  // Every frame takes 1 + a slots and every ACK a slots, so both channels are
  // FIFO in send order and plain queues suffice.
  const toRx: { at: number; send: Send }[] = [];
  let rxHead = 0;
  const toTx: { at: number; ack: number }[] = [];
  let txHead = 0;
  const tries: number[] = [];
  const lastSent: number[] = [];

  let base = 0;
  let next = 0;
  const ackedSr: boolean[] = [];
  const due: number[] = []; // SR frames whose timer expired, awaiting the link

  let expected = 0;
  const held: boolean[] = [];
  const deliveredAt: number[] = [];
  const baseAt: number[] = [];

  for (let t = 0; t <= horizon; t++) {
    while (rxHead < toRx.length && toRx[rxHead].at <= t) {
      const { send } = toRx[rxHead++];
      const s = send.seq;
      let ack: number;
      if (proto === "gbn") {
        if (s === expected) {
          send.outcome = "new";
          expected++;
          deliveredAt.push(t);
        } else send.outcome = s > expected ? "discard" : "dup";
        ack = expected;
      } else {
        if (s < expected || held[s]) send.outcome = "dup";
        else {
          send.outcome = "new";
          held[s] = true;
          while (held[expected]) {
            expected++;
            deliveredAt.push(t);
          }
        }
        ack = s;
      }
      toTx.push({ at: t + a, ack });
    }
    if (t === horizon) break;

    while (txHead < toTx.length && toTx[txHead].at <= t) {
      const { ack } = toTx[txHead++];
      if (proto === "gbn") {
        if (ack > base) base = ack;
        if (next < base) next = base;
      } else if (ack >= base) {
        ackedSr[ack] = true;
        while (ackedSr[base]) base++;
      }
    }

    if (proto === "gbn") {
      if (base < next && t >= lastSent[base] + 1 + To) next = base;
    } else {
      for (let s = base; s < next; s++) {
        if (!ackedSr[s] && !due.includes(s) && t >= lastSent[s] + 1 + To) due.push(s);
      }
      due.sort((x, y) => x - y);
    }

    let seq = -1;
    if (proto === "sr") {
      while (due.length && seq < 0) {
        const s = due.shift()!;
        if (s >= base && !ackedSr[s]) seq = s;
      }
    }
    if (seq < 0 && next < base + W && next < frames) seq = next++;
    baseAt.push(base);
    if (seq >= 0) {
      const k = tries[seq] ?? 0;
      tries[seq] = k + 1;
      lastSent[seq] = t;
      const send: Send = { t, seq, k, outcome: lossU(seed, seq, k) < p ? "lost" : "flight" };
      sends.push(send);
      if (send.outcome !== "lost") toRx.push({ at: t + 1 + a, send });
    }
  }
  return { sends, deliveredAt, baseAt };
}

/** Frames delivered in order per slot over a long run. */
export function efficiency(P: Params, horizon: number): number {
  return simulate(P, horizon).deliveredAt.length / horizon;
}

/**
 * Long-run efficiency from the textbook analysis, with the timer generalized to
 * T_o slots. R = 1 + 2a is the round trip and K = 1 + T_o the slots from the
 * start of a lost transmission to the start of its retransmission. For
 * Selective Repeat this is the usual (1 - p) min(1, W / R), which assumes the
 * window never blocks while a retransmission is outstanding.
 */
export function closedForm(proto: Proto, W: number, a: number, p: number, timeout = 2 * a): number {
  const R = 1 + 2 * a;
  const K = 1 + timeout;
  if (W === 1) return (1 - p) / ((1 - p) * R + p * K);
  if (proto === "gbn") {
    if (W >= K) return (1 - p) / (1 - p + K * p);
    return (Math.min(1, W / R) * (1 - p)) / (1 - p + W * p);
  }
  return Math.min(1, W / R) * (1 - p);
}

/**
 * Whether closedForm is the long-run efficiency of the model: always for
 * stop-and-wait, for Go-Back-N when W >= K, and for Selective Repeat when
 * W >= K + R, so that the window never blocks during a recovery. Below that,
 * Selective Repeat's value is only an upper bound, and Go-Back-N's is an
 * approximation the text does not derive.
 */
export function closedFormHolds(proto: Proto, W: number, a: number, timeout = 2 * a): boolean {
  const R = 1 + 2 * a;
  const K = 1 + timeout;
  if (W === 1) return true;
  return proto === "gbn" ? W >= K : W >= K + R;
}

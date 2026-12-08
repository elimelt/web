// Head-of-line blocking model for the QUIC note
// (systems/networks/5-application/quic-http2-http3).
//
// One sender transmits `streams * perStream` equal packets back to back over
// a link that serializes one packet in `txMs`, with one-way delay rttMs / 2
// in each direction. Each packet carries data of one stream; the scheduler
// either interleaves the streams packet by packet (round robin, as HTTP/2 and
// HTTP/3 servers do for incremental responses, RFC 9218 §10) or sends them one
// after another. The sender's window is assumed to cover the whole transfer,
// so congestion control never delays a packet. At most one original packet is
// lost; its retransmission is not.
//
// Loss detection uses the acknowledgment-based rules, for a connection whose
// RTT estimate is already the path's (smoothed_rtt = latest_rtt = rttMs + txMs,
// the delay from the start of a packet's transmission to its ACK):
//
//   tcp   fast retransmit on the third duplicate ACK (RFC 5681 §3.2; with SACK,
//         three segments above the hole, RFC 6675 DupThresh). The receiver
//         acknowledges an out-of-order segment immediately (RFC 5681 §4.2).
//   quic  RFC 9002 §6.1: lost once a packet kPacketThreshold = 3 numbers later
//         is acknowledged, or once a later packet is acknowledged and the
//         packet was sent kTimeThreshold * max(smoothed_rtt, latest_rtt) ago
//         (kTimeThreshold = 9/8, at least kGranularity = 1 ms), with a timer
//         for the remainder. The receiver acknowledges a packet that arrives
//         after a gap immediately (RFC 9000 §13.2.1).
//
// The retransmission is sent as soon as the packet being serialized finishes.
// Delivery to the application differs: TCP releases a byte once every earlier
// byte of the connection has arrived; QUIC releases a stream's bytes once
// every earlier byte of the same stream has arrived (RFC 9000 §2.2).
//
// The last three packets cannot be lost here: their loss is found by a timer
// (RTO or RACK-TLP for TCP, the probe timeout for QUIC), which the model leaves
// out. This is a simulation, not a measurement.

export type Proto = "tcp" | "quic";
export type Sched = "interleaved" | "sequential";

export interface Config {
  rttMs: number;
  txMs: number;
  streams: number;
  perStream: number;
  sched: Sched;
  drop: number | null; // index of the lost original packet
}

export const K_PACKET_THRESHOLD = 3;
export const K_TIME_THRESHOLD = 9 / 8;
export const K_GRANULARITY_MS = 1;
export const DUP_THRESH = 3;

export interface Pkt {
  i: number; // original index (connection byte order)
  stream: number;
  k: number; // position within its stream
  sent: number; // start of the transmission that arrived
  arrived: number; // ms, when the copy that counts reached the receiver
  delivered: number; // ms, when the application received it
  lost: boolean; // the original was lost; arrived is the retransmission's
}

export interface StreamResult {
  stream: number;
  hold: number; // longest time an arrived packet waited for delivery, ms
  held: number; // packets that waited longer than 1e-9 ms
  end: number; // last delivery, ms
}

export interface Result {
  proto: Proto;
  pkts: Pkt[];
  streams: StreamResult[];
  detectAt: number | null; // ms, when the sender declared the loss
  rule: "dupack" | "packet" | "time" | null;
  retransmitAt: number | null;
  end: number;
}

export const total = (c: Config): number => c.streams * c.perStream;

/** The stream and the position within it of original packet i. */
export function streamOf(i: number, c: Config): { stream: number; k: number } {
  if (c.sched === "interleaved") return { stream: i % c.streams, k: Math.floor(i / c.streams) };
  return { stream: Math.floor(i / c.perStream), k: i % c.perStream };
}

/** Whether packet i may be dropped: at least three packets must follow it. */
export const droppable = (i: number, c: Config): boolean => i >= 0 && i + 3 <= total(c) - 1;

/** Time the sender declares original packet L lost, and the rule that fired. */
export function detection(proto: Proto, L: number, c: Config): { at: number; rule: "dupack" | "packet" | "time" } {
  const d = c.rttMs / 2;
  const sent = (i: number) => i * c.txMs; // originals before L+3 all precede any retransmission
  const ackAt = (i: number) => sent(i) + c.txMs + 2 * d;
  if (proto === "tcp") return { at: ackAt(L + DUP_THRESH), rule: "dupack" };
  const byPacket = ackAt(L + K_PACKET_THRESHOLD);
  const srtt = c.rttMs + c.txMs;
  const lossDelay = Math.max(K_TIME_THRESHOLD * srtt, K_GRANULARITY_MS);
  const byTime = Math.max(ackAt(L + 1), sent(L) + lossDelay);
  return byTime < byPacket ? { at: byTime, rule: "time" } : { at: byPacket, rule: "packet" };
}

export function simulate(proto: Proto, c: Config): Result {
  const n = total(c);
  const d = c.rttMs / 2;
  const drop = c.drop !== null && droppable(c.drop, c) ? c.drop : null;
  const det = drop === null ? null : detection(proto, drop, c);
  // Transmission schedule: originals back to back; the retransmission takes
  // the first slot that starts at or after the detection time.
  const sent = new Array<number>(n);
  let t = 0;
  let retransmitAt: number | null = null;
  for (let i = 0; i < n; i++) {
    if (det && retransmitAt === null && t >= det.at) {
      retransmitAt = t;
      t += c.txMs;
    }
    sent[i] = t;
    t += c.txMs;
  }
  if (det && retransmitAt === null) retransmitAt = Math.max(t, det.at);
  const pkts: Pkt[] = [];
  for (let i = 0; i < n; i++) {
    const { stream, k } = streamOf(i, c);
    const lost = i === drop;
    const s = lost ? retransmitAt! : sent[i];
    pkts.push({ i, stream, k, sent: s, arrived: s + c.txMs + d, delivered: 0, lost });
  }
  // Release to the application.
  if (proto === "tcp") {
    let ready = 0;
    for (const p of pkts) {
      ready = Math.max(ready, p.arrived);
      p.delivered = ready;
    }
  } else {
    const ready = new Array<number>(c.streams).fill(0);
    for (const p of pkts) {
      ready[p.stream] = Math.max(ready[p.stream], p.arrived);
      p.delivered = ready[p.stream];
    }
  }
  const streams: StreamResult[] = [];
  for (let s = 0; s < c.streams; s++) {
    const mine = pkts.filter((p) => p.stream === s);
    const waits = mine.map((p) => p.delivered - p.arrived);
    streams.push({
      stream: s,
      hold: Math.max(...waits),
      held: waits.filter((w) => w > 1e-9).length,
      end: Math.max(...mine.map((p) => p.delivered)),
    });
  }
  return {
    proto,
    pkts,
    streams,
    detectAt: det ? det.at : null,
    rule: det ? det.rule : null,
    retransmitAt,
    end: Math.max(...streams.map((s) => s.end)),
  };
}

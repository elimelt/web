// Radios on a floor plan, under a unit-disk model: two radios hear each other
// when they are within RANGE meters, and a reception fails when any other
// radio in range of the receiver transmits in the same slot. From the
// geometry the model labels hidden and exposed pairs of flows, then runs three
// slotted MAC protocols on the same saturated flows with the same seed:
//
// - csma: p-persistent carrier sense, DATA only;
// - maca: Karn's MACA, RTS/CTS without carrier sense or acknowledgments;
// - dcf: 802.11-style RTS/CTS/DATA/ACK with physical carrier sense and a
//   network allocation vector (NAV) set from every overheard frame.
//
// The simulators must stay in step with reference.py beside the
// wireless note, which replays the same seeds and must match exactly.

import { mulberry32 } from "../../shared/random";

export const RANGE = 15; // meters
export const W = 60;
export const H = 36;
export const DATA = 8; // slots per data frame
export const P = 0.1; // per-slot attempt probability of a backlogged sender
export const SLOTS = 20000;
export const SEED = 461;

export interface Node {
  id: string;
  kind: "sta" | "ap";
  x: number;
  y: number;
}

export interface Flow {
  from: string;
  to: string;
}

export interface Scene {
  nodes: Node[];
  flows: Flow[];
}

export const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

/** hears[i][j]: radios i and j are within range of each other. */
export function hearing(nodes: Node[]): boolean[][] {
  return nodes.map((a, i) => nodes.map((b, j) => i !== j && dist(a, b) <= RANGE));
}

export interface Pair {
  kind: "hidden" | "exposed";
  /** Flow indices. For hidden: `b`'s sender is hidden from `a`'s sender and interferes at `a`'s receiver. */
  a: number;
  b: number;
}

/** Hidden and exposed relations between every ordered pair of flows. */
export function classify(scene: Scene): Pair[] {
  const idx = new Map(scene.nodes.map((n, i) => [n.id, i]));
  const hears = hearing(scene.nodes);
  const out: Pair[] = [];
  const f = scene.flows.map((fl) => ({ s: idx.get(fl.from)!, r: idx.get(fl.to)! }));
  for (let a = 0; a < f.length; a++) {
    for (let b = 0; b < f.length; b++) {
      if (a === b || f[a].s === f[b].s) continue;
      // b's sender cannot hear a's sender, yet reaches a's receiver.
      if (!hears[f[a].s][f[b].s] && hears[f[b].s][f[a].r] && f[b].s !== f[a].r) out.push({ kind: "hidden", a, b });
      // The senders hear each other, but neither reaches the other's receiver.
      if (a < b && hears[f[a].s][f[b].s] && !hears[f[a].s][f[b].r] && !hears[f[b].s][f[a].r] && f[a].r !== f[b].r)
        out.push({ kind: "exposed", a, b });
    }
  }
  return out;
}

// ---- Simulation.

export type Protocol = "csma" | "maca" | "dcf";
type FrameType = "RTS" | "CTS" | "DATA" | "ACK";

interface Tx {
  node: number;
  type: FrameType;
  to: number;
  flow: number;
  start: number;
  end: number;
}

export interface SimResult {
  /** New data frames delivered per flow. */
  delivered: number[];
  /** Share of slots spent delivering each flow's data. */
  share: number[];
}

type Sender = { state: "contend" | "wait" | "data"; expect: FrameType | null; at: number; seq: number; corrupt: boolean };

/**
 * Runs one protocol for `slots` slots with every sender saturated. In each
 * slot, flows are visited in index order and each sender that may contend
 * draws one number from the shared generator; a draw below p starts a frame
 * (DATA for csma, RTS otherwise). A node decodes a slot when it is not
 * transmitting and exactly one radio in range is.
 */
export function simulate(scene: Scene, protocol: Protocol, slots = SLOTS, seed = SEED, p = P): SimResult {
  const N = scene.nodes.length;
  const idx = new Map(scene.nodes.map((n, i) => [n.id, i]));
  const hears = hearing(scene.nodes);
  const flows = scene.flows.map((f) => ({ s: idx.get(f.from)!, r: idx.get(f.to)! }));
  const F = flows.length;
  const rng = mulberry32(seed);
  // Pending transmissions per node; a node has at most a couple at a time.
  const sched: Tx[][] = Array.from({ length: N }, () => []);
  const at = (n: number, slot: number): Tx | null => {
    for (const x of sched[n]) if (x.start <= slot && slot <= x.end) return x;
    return null;
  };
  const nav = new Array(N).fill(0); // first slot at which the node's NAV is clear
  const snd: Sender[] = flows.map(() => ({ state: "contend", expect: null, at: -1, seq: 0, corrupt: false }));
  const lastDelivered = new Array(F).fill(-1);
  const delivered = new Array(F).fill(0);
  let prevBusy = new Uint8Array(N);
  let busy = new Uint8Array(N);
  const tx: Array<Tx | null> = new Array(N).fill(null);
  const decoded: Array<Tx | null> = new Array(N).fill(null);

  const send = (node: number, type: FrameType, to: number, flow: number, start: number, len: number) => {
    sched[node].push({ node, type, to, flow, start, end: start + len - 1 });
  };

  for (let t = 0; t < slots; t++) {
    // 1. Contention.
    for (let f = 0; f < F; f++) {
      const { s, r } = flows[f];
      if (snd[f].state !== "contend" || at(s, t)) continue;
      if (protocol !== "maca" && prevBusy[s]) continue;
      if (protocol !== "csma" && nav[s] > t) continue;
      if (rng() >= p) continue;
      if (protocol === "csma") {
        send(s, "DATA", r, f, t, DATA);
        snd[f].state = "data";
      } else {
        send(s, "RTS", r, f, t, 1);
        Object.assign(snd[f], { state: "wait", expect: "CTS", at: t + 1 });
      }
    }

    // 2. Transmissions in this slot and what each node decodes.
    for (let n = 0; n < N; n++) {
      tx[n] = at(n, t);
      decoded[n] = null;
    }
    for (let n = 0; n < N; n++) {
      let heard: Tx | null = null;
      let count = 0;
      for (let m = 0; m < N; m++) {
        if (m !== n && tx[m] && hears[n][m]) {
          count++;
          heard = tx[m];
        }
      }
      busy[n] = count > 0 || tx[n] !== null ? 1 : 0;
      if (!tx[n] && count === 1) decoded[n] = heard;
    }

    // 3. Data frames: one undecoded slot at the receiver corrupts the frame.
    for (let f = 0; f < F; f++) {
      const { s, r } = flows[f];
      const cur = tx[s];
      if (!cur || cur.type !== "DATA") continue;
      if (t === cur.start) snd[f].corrupt = false;
      if (decoded[r] !== cur) snd[f].corrupt = true;
      if (t !== cur.end) continue;
      if (!snd[f].corrupt) {
        if (snd[f].seq > lastDelivered[f]) {
          lastDelivered[f] = snd[f].seq;
          delivered[f]++;
        }
        if (protocol === "dcf" && !at(r, t + 1)) send(r, "ACK", s, f, t + 1, 1);
      }
      if (protocol === "dcf") Object.assign(snd[f], { state: "wait", expect: "ACK", at: t + 1 });
      else Object.assign(snd[f], { state: "contend", seq: snd[f].seq + 1 });
    }

    // 4. Answers to control frames, and NAV from overheard frames.
    for (let n = 0; n < N; n++) {
      const d = decoded[n];
      if (!d) continue;
      const f = d.flow;
      if (d.to === n) {
        if (d.type === "RTS") {
          if (nav[n] <= t + 1 && !at(n, t + 1)) send(n, "CTS", d.node, f, t + 1, 1);
        } else if (d.type === "CTS" && snd[f].state === "wait" && snd[f].expect === "CTS" && snd[f].at === t) {
          send(n, "DATA", d.node, f, t + 1, DATA);
          Object.assign(snd[f], { state: "data", expect: null });
        } else if (d.type === "ACK" && snd[f].state === "wait" && snd[f].expect === "ACK" && snd[f].at === t) {
          Object.assign(snd[f], { state: "contend", expect: null, seq: snd[f].seq + 1 });
        }
      } else if (protocol === "dcf") {
        const clear = d.type === "RTS" ? t + DATA + 3 : d.type === "CTS" ? t + DATA + 2 : d.type === "DATA" ? d.end + 2 : 0;
        nav[n] = Math.max(nav[n], clear);
      } else if (protocol === "maca") {
        const clear = d.type === "RTS" ? t + 2 : d.type === "CTS" ? t + DATA + 1 : 0;
        nav[n] = Math.max(nav[n], clear);
      }
    }

    // 5. A CTS or ACK that did not arrive when expected: back to contention.
    for (let f = 0; f < F; f++) {
      if (snd[f].state === "wait" && snd[f].at === t) Object.assign(snd[f], { state: "contend", expect: null });
    }
    for (let n = 0; n < N; n++) {
      const q = sched[n];
      for (let k = q.length - 1; k >= 0; k--) if (q[k].end <= t) q.splice(k, 1);
    }
    [prevBusy, busy] = [busy, prevBusy];
  }
  return { delivered, share: delivered.map((d) => (d * DATA) / slots) };
}

// ---- Scenes.

export const PRESETS: Record<string, { label: string; scene: Scene }> = {
  cells: {
    label: "Two cells",
    scene: {
      nodes: [
        { id: "AP1", kind: "ap", x: 11, y: 18 },
        { id: "S1", kind: "sta", x: 23, y: 18 },
        { id: "S2", kind: "sta", x: 33, y: 18 },
        { id: "AP2", kind: "ap", x: 45, y: 18 },
      ],
      flows: [
        { from: "S1", to: "AP1" },
        { from: "S2", to: "AP2" },
      ],
    },
  },
  hidden: {
    label: "One access point",
    scene: {
      nodes: [
        { id: "S1", kind: "sta", x: 14, y: 20 },
        { id: "AP", kind: "ap", x: 28, y: 16 },
        { id: "S2", kind: "sta", x: 42, y: 20 },
      ],
      flows: [
        { from: "S1", to: "AP" },
        { from: "S2", to: "AP" },
      ],
    },
  },
};

export function cloneScene(s: Scene): Scene {
  return { nodes: s.nodes.map((n) => ({ ...n })), flows: s.flows.map((f) => ({ ...f })) };
}

export const clampX = (x: number): number => Math.min(W - 1, Math.max(1, x));
export const clampY = (y: number): number => Math.min(H - 1, Math.max(1, y));

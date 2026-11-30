// Deficit round robin (Shreedhar and Varghese) on flows that are all
// backlogged at time 0, next to the fluid GPS reference and packet-by-packet
// WFQ on the same packets. Time is measured in byte-times: the link sends one
// byte per unit, so a packet of L bytes occupies the link for L units.
// No DOM access: the tests and render.ts run this in Node.

export interface FlowSpec {
  name: string;
  sizes: number[];
}

export interface Scenario {
  label: string;
  quantum: number;
  flows: FlowSpec[];
}

// "trace" takes eight consecutive packets from four directional flows of the
// tcpreplay smallFlows.pcap capture (flow ids 158, 5, 532 and 500 in
// fq-experiments/parse_pcap.py's numbering).
export const PRESETS: Record<string, Scenario> = {
  abc: {
    label: "Deficit round robin on three flows, quantum 500 bytes",
    quantum: 500,
    flows: [
      { name: "A", sizes: [1000, 1000, 1000] },
      { name: "B", sizes: [600, 600, 600] },
      { name: "C", sizes: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100] },
    ],
  },
  "abc-small": {
    label: "Deficit round robin with a quantum smaller than the largest packet",
    quantum: 100,
    flows: [
      { name: "A", sizes: [1000, 1000, 1000] },
      { name: "B", sizes: [600, 600, 600] },
      { name: "C", sizes: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100] },
    ],
  },
  trace: {
    label: "Deficit round robin on packet sizes from a real capture",
    quantum: 1514,
    flows: [
      { name: "Bulk", sizes: [1514, 1514, 1514, 1514, 1514, 1514, 1514, 1514] },
      { name: "Mixed", sizes: [1484, 345, 280, 99, 60, 440, 1484, 100] },
      { name: "Stream", sizes: [242, 566, 566, 566, 566, 566, 566, 566] },
      { name: "ACKs", sizes: [377, 54, 54, 54, 54, 54, 54, 54] },
    ],
  },
};

export const presetKey = (p: unknown): string => (typeof p === "string" && p in PRESETS ? p : "abc");

export interface Packet {
  flow: number;
  k: number; // index within its flow
  size: number;
  tag: number; // virtual finish tag (cumulative bytes of its flow)
  gps: number; // fluid GPS finish time
  wfq: number; // departure under packet-by-packet WFQ
  drr: number; // departure under DRR
  visit: number; // index of the DRR visit that sent it
}

export interface Visit {
  round: number;
  flow: number;
  before: number; // deficit carried in
  credit: number; // before + quantum
  sent: number[]; // packet ids, in order
  after: number; // deficit kept (0 if the queue emptied)
  emptied: boolean;
  blockedBy: number; // size of the head packet that did not fit, or 0
}

export interface Sim {
  quantum: number;
  packets: Packet[];
  byFlow: number[][]; // packet ids per flow
  visits: Visit[];
  total: number;
  lmax: number;
}

/** Fluid GPS with equal weights, every packet present at time 0. */
export function gpsFinish(flows: number[][]): number[][] {
  const tags = flows.map((sizes) => {
    let c = 0;
    return sizes.map((L) => (c += L));
  });
  const events: { v: number; f: number; k: number }[] = [];
  tags.forEach((t, f) => t.forEach((v, k) => events.push({ v, f, k })));
  events.sort((a, b) => a.v - b.v || a.f - b.f);
  const out = flows.map((s) => s.map(() => 0));
  let active = flows.filter((s) => s.length > 0).length;
  let V = 0;
  let t = 0;
  for (const e of events) {
    t += (e.v - V) * active;
    V = e.v;
    out[e.f][e.k] = t;
    if (e.k === flows[e.f].length - 1) active -= 1;
  }
  return out;
}

export function simulate(flows: number[][], quantum: number): Sim {
  const packets: Packet[] = [];
  const byFlow: number[][] = flows.map(() => []);
  const gps = gpsFinish(flows);
  flows.forEach((sizes, f) => {
    let c = 0;
    sizes.forEach((size, k) => {
      c += size;
      byFlow[f].push(packets.length);
      packets.push({ flow: f, k, size, tag: c, gps: gps[f][k], wfq: 0, drr: 0, visit: -1 });
    });
  });

  // WFQ: with every packet present at time 0, the packet system sends in
  // increasing finish tag (ties to the lower flow index).
  let clock = 0;
  for (const id of packets.map((_, i) => i).sort((a, b) => packets[a].tag - packets[b].tag || packets[a].flow - packets[b].flow)) {
    clock += packets[id].size;
    packets[id].wfq = clock;
  }

  // DRR, one visit at a time.
  const head = flows.map(() => 0);
  const deficit = flows.map(() => 0);
  const visits: Visit[] = [];
  const q = Math.max(1, quantum);
  clock = 0;
  let round = 0;
  while (head.some((h, f) => h < flows[f].length)) {
    round += 1;
    for (let f = 0; f < flows.length; f++) {
      if (head[f] >= flows[f].length) continue;
      const before = deficit[f];
      deficit[f] += q;
      const credit = deficit[f];
      const sent: number[] = [];
      while (head[f] < flows[f].length && flows[f][head[f]] <= deficit[f]) {
        const id = byFlow[f][head[f]];
        deficit[f] -= flows[f][head[f]];
        clock += flows[f][head[f]];
        packets[id].drr = clock;
        packets[id].visit = visits.length;
        sent.push(id);
        head[f] += 1;
      }
      const emptied = head[f] >= flows[f].length;
      if (emptied) deficit[f] = 0;
      visits.push({ round, flow: f, before, credit, sent, after: deficit[f], emptied, blockedBy: emptied ? 0 : flows[f][head[f]] });
    }
  }
  const lmax = Math.max(1, ...packets.map((p) => p.size));
  return { quantum: q, packets, byFlow, visits, total: clock, lmax };
}

/** State after the first `steps` visits. */
export interface View {
  steps: number;
  now: number; // byte-time at which the last sent packet finished
  deficit: number[]; // per flow, after its latest visit
  sentCount: number;
  maxLag: number; // max over sent packets of drr - gps
  lagPacket: number; // id of that packet, or -1
  last: Visit | null;
}

export function view(sim: Sim, steps: number): View {
  const s = Math.max(0, Math.min(steps, sim.visits.length));
  const deficit = sim.byFlow.map(() => 0);
  let now = 0;
  let sentCount = 0;
  let maxLag = -Infinity;
  let lagPacket = -1;
  for (let i = 0; i < s; i++) {
    const v = sim.visits[i];
    deficit[v.flow] = v.after;
    for (const id of v.sent) {
      const p = sim.packets[id];
      now = p.drr;
      sentCount += 1;
      if (p.drr - p.gps > maxLag) {
        maxLag = p.drr - p.gps;
        lagPacket = id;
      }
    }
  }
  return { steps: s, now, deficit, sentCount, maxLag: lagPacket < 0 ? 0 : maxLag, lagPacket, last: s > 0 ? sim.visits[s - 1] : null };
}

export function maxLag(sim: Sim, key: "drr" | "wfq"): number {
  return Math.max(...sim.packets.map((p) => p[key] - p.gps));
}

/** Visits per packet sent, the DRR work measure. */
export const visitsPerPacket = (sim: Sim): number => sim.visits.length / Math.max(1, sim.packets.length);

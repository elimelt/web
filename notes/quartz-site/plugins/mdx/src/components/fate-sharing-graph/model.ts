// The fate-sharing graph's model: a mesh of gateways between hosts A and B,
// and one connection between the hosts kept in two ways. Under datagrams
// (Clark's design) the connection's state lives in A and B, so the
// connection survives any set of gateway failures that leaves some path; the
// routing simply moves to it. Under a virtual circuit the state lives in the
// gateways on the path chosen at setup, so the connection is lost when any of
// them fails, even if another path exists. A host failure loses the
// connection under both models: that is the loss fate sharing accepts.

export interface Node {
  id: string;
  x: number;
  y: number;
  host?: boolean;
}

export const NODES: Node[] = [
  { id: "A", x: 44, y: 175, host: true },
  { id: "G1", x: 178, y: 78 },
  { id: "G2", x: 178, y: 272 },
  { id: "G3", x: 320, y: 46 },
  { id: "G4", x: 320, y: 175 },
  { id: "G5", x: 320, y: 304 },
  { id: "G6", x: 462, y: 78 },
  { id: "G7", x: 462, y: 272 },
  { id: "B", x: 596, y: 175, host: true },
];

export const EDGES: Array<[string, string]> = [
  ["A", "G1"],
  ["A", "G2"],
  ["G1", "G2"],
  ["G1", "G3"],
  ["G1", "G4"],
  ["G2", "G4"],
  ["G2", "G5"],
  ["G3", "G6"],
  ["G4", "G6"],
  ["G4", "G7"],
  ["G5", "G7"],
  ["G6", "G7"],
  ["G6", "B"],
  ["G7", "B"],
];

export const GATEWAYS = NODES.filter((n) => !n.host).map((n) => n.id);

const neighbours = new Map<string, string[]>(NODES.map((n) => [n.id, []]));
for (const [a, b] of EDGES) {
  neighbours.get(a)!.push(b);
  neighbours.get(b)!.push(a);
}
for (const list of neighbours.values()) list.sort();

/**
 * A shortest path from A to B through live nodes, by breadth-first search with
 * neighbours taken in name order, so the same failures always give the same
 * path. Null when A and B are disconnected or either host is down.
 */
export function shortestPath(failed: ReadonlySet<string>): string[] | null {
  if (failed.has("A") || failed.has("B")) return null;
  const prev = new Map<string, string>();
  const seen = new Set(["A"]);
  const queue = ["A"];
  while (queue.length) {
    const u = queue.shift()!;
    if (u === "B") break;
    for (const v of neighbours.get(u)!) {
      if (seen.has(v) || failed.has(v)) continue;
      seen.add(v);
      prev.set(v, u);
      queue.push(v);
    }
  }
  if (!seen.has("B")) return null;
  const path = ["B"];
  while (path[0] !== "A") path.unshift(prev.get(path[0])!);
  return path;
}

export interface Status {
  /** Datagrams: alive while some path of live gateways joins the two live hosts. */
  datagram: { alive: boolean; route: string[] | null; why: string };
  /** Virtual circuit: alive while both hosts and every gateway holding its state are up. */
  circuit: { alive: boolean; path: string[]; lost: string[] };
}

/** The state of a connection whose circuit was set up along `circuit`, after `failed` went down. */
export function status(circuit: string[], failed: ReadonlySet<string>): Status {
  const route = shortestPath(failed);
  const hostDown = ["A", "B"].filter((h) => failed.has(h));
  const lost = circuit.filter((n) => failed.has(n));
  return {
    datagram: {
      alive: route !== null,
      route,
      why: hostDown.length ? `host ${hostDown.join(" and ")} failed` : route ? "" : "no path of live gateways is left",
    },
    circuit: { alive: lost.length === 0, path: circuit, lost },
  };
}

export const choose = (n: number, k: number): number => {
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
};

/**
 * Over every set of exactly k failed gateways (hosts up), how many leave the
 * datagram connection alive and how many leave the circuit alive.
 */
export function survivalCounts(circuit: string[], k: number): { total: number; datagram: number; circuit: number } {
  let total = 0;
  let datagram = 0;
  let circ = 0;
  const n = GATEWAYS.length;
  for (let mask = 0; mask < 1 << n; mask++) {
    let bits = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) bits++;
    if (bits !== k) continue;
    const failed = new Set(GATEWAYS.filter((_, i) => mask & (1 << i)));
    const s = status(circuit, failed);
    total++;
    if (s.datagram.alive) datagram++;
    if (s.circuit.alive) circ++;
  }
  return { total, datagram, circuit: circ };
}

/** The circuit a connection opened with nothing failed would use. */
export const INITIAL_CIRCUIT = shortestPath(new Set())!;

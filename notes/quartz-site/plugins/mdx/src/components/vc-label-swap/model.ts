// The virtual circuit model: four hosts and four switches. Setting up a
// circuit along a path gives it, on every link it crosses, the lowest VCI
// that no other circuit uses on that link, and installs one row in each
// switch on the path: (incoming interface, incoming VCI) -> (outgoing
// interface, outgoing VCI). Forwarding uses nothing but those rows.
//
// Interfaces at S1, S2 and S3 are numbered as in the networking-services
// note's example, whose circuit A -> S1 -> S2 -> S3 -> B with VCIs 3, 12, 5
// and 7 is the starting state, configured by hand as a permanent circuit.

export interface Node {
  id: string;
  kind: "host" | "switch";
}

export const NODES: Node[] = ["A", "S1", "S2", "S3", "B", "D", "C", "S4"].map((id) => ({ id, kind: id.startsWith("S") ? "switch" : "host" }));

/** Links as [node, interface at node, node, interface at node]; hosts have interface 0. */
export const LINKS: [string, number, string, number][] = [
  ["A", 0, "S1", 0],
  ["S1", 2, "S2", 1],
  ["S2", 3, "S3", 0],
  ["S3", 1, "B", 0],
  ["D", 0, "S2", 0],
  ["C", 0, "S4", 0],
  ["S4", 1, "S1", 1],
  ["S4", 2, "S2", 2],
  ["S4", 3, "S3", 2],
];

export const HOSTS = NODES.filter((n) => n.kind === "host").map((n) => n.id);
export const SWITCHES = NODES.filter((n) => n.kind === "switch").map((n) => n.id);
export const node = (id: string) => NODES.find((n) => n.id === id)!;
export const MAX_CIRCUITS = 12;

/** The link between two nodes, by index, or -1. */
export function linkBetween(a: string, b: string): number {
  return LINKS.findIndex(([x, , y]) => (x === a && y === b) || (x === b && y === a));
}

/** The interface of node n that faces its neighbor. */
export function iface(n: string, neighbor: string): number {
  const l = LINKS[linkBetween(n, neighbor)];
  return l[0] === n ? l[1] : l[3];
}

/** The neighbor of n out of interface i, or null. */
export function neighborAt(n: string, i: number): string | null {
  for (const [x, ix, y, iy] of LINKS) {
    if (x === n && ix === i) return y;
    if (y === n && iy === i) return x;
  }
  return null;
}

export const neighbors = (n: string): string[] => LINKS.flatMap(([x, , y]) => (x === n ? [y] : y === n ? [x] : []));

export interface Circuit {
  id: number;
  /** host, switch, ..., switch, host */
  path: string[];
  /** One VCI per link of the path. */
  vcis: number[];
  permanent: boolean;
}

export interface Network {
  circuits: Circuit[];
  next: number;
}

export interface Row {
  inIf: number;
  inVci: number;
  outIf: number;
  outVci: number;
  circuit: number;
}

/** Why a path cannot carry a circuit, or null if it can. */
export function pathError(path: string[]): string | null {
  if (path.length < 3) return "A circuit runs from a host through at least one switch to another host.";
  if (node(path[0]).kind !== "host" || node(path[path.length - 1]).kind !== "host") return "A circuit starts and ends at a host.";
  if (path.slice(1, -1).some((n) => node(n).kind !== "switch")) return "Only switches can sit inside a circuit.";
  if (new Set(path).size !== path.length) return "A circuit visits each node once.";
  for (let i = 1; i < path.length; i++) if (linkBetween(path[i - 1], path[i]) < 0) return `${path[i - 1]} has no link to ${path[i]}.`;
  return null;
}

export function inUse(net: Network, link: number): number[] {
  const used: number[] = [];
  for (const c of net.circuits) {
    for (let i = 1; i < c.path.length; i++) if (linkBetween(c.path[i - 1], c.path[i]) === link) used.push(c.vcis[i - 1]);
  }
  return used.sort((a, b) => a - b);
}

export function lowestFree(net: Network, link: number): number {
  const used = new Set(inUse(net, link));
  let v = 1;
  while (used.has(v)) v++;
  return v;
}

export type Setup = { ok: true; net: Network; circuit: Circuit } | { ok: false; why: string };

/** Sets up a circuit along a path, with the lowest free VCI on each link unless VCIs are given. */
export function setup(net: Network, path: string[], vcis?: number[]): Setup {
  const why = pathError(path);
  if (why) return { ok: false, why };
  if (net.circuits.length >= MAX_CIRCUITS) return { ok: false, why: `This figure holds at most ${MAX_CIRCUITS} circuits; tear one down first.` };
  const chosen = path.slice(1).map((n, i) => vcis?.[i] ?? lowestFree(net, linkBetween(path[i], n)));
  for (let i = 1; i < path.length; i++) {
    if (inUse(net, linkBetween(path[i - 1], path[i])).includes(chosen[i - 1])) return { ok: false, why: `VCI ${chosen[i - 1]} is taken on ${path[i - 1]}–${path[i]}.` };
  }
  const circuit: Circuit = { id: net.next, path: [...path], vcis: chosen, permanent: !!vcis };
  return { ok: true, net: { circuits: [...net.circuits, circuit], next: net.next + 1 }, circuit };
}

export const teardown = (net: Network, id: number): Network => ({ ...net, circuits: net.circuits.filter((c) => c.id !== id) });

/** Every switch's VC table. */
export function tables(net: Network): Map<string, Row[]> {
  const out = new Map<string, Row[]>(SWITCHES.map((s) => [s, []]));
  for (const c of net.circuits) {
    for (let i = 1; i < c.path.length - 1; i++) {
      const sw = c.path[i];
      out.get(sw)!.push({ inIf: iface(sw, c.path[i - 1]), inVci: c.vcis[i - 1], outIf: iface(sw, c.path[i + 1]), outVci: c.vcis[i], circuit: c.id });
    }
  }
  for (const rows of out.values()) rows.sort((a, b) => a.inIf - b.inIf || a.inVci - b.inVci);
  return out;
}

export interface Hop {
  from: string;
  to: string;
  vci: number;
  /** The row used at `to` if it is a switch. */
  row: Row | null;
}

/**
 * Forwards a packet that host `src` sends on its link with VCI `vci`, using
 * only the switches' tables. Returns the hops, or an error if a table has no
 * row for the packet.
 */
export function forward(net: Network, src: string, vci: number): { hops: Hop[]; error: string | null } {
  const t = tables(net);
  const hops: Hop[] = [];
  let from = src;
  let at = neighbors(src)[0];
  let label = vci;
  for (let guard = 0; guard < 20; guard++) {
    if (node(at).kind === "host") {
      hops.push({ from, to: at, vci: label, row: null });
      return { hops, error: null };
    }
    const inIf = iface(at, from);
    const row = t.get(at)!.find((r) => r.inIf === inIf && r.inVci === label) ?? null;
    hops.push({ from, to: at, vci: label, row });
    if (!row) return { hops, error: `${at} has no row for interface ${inIf}, VCI ${label}.` };
    from = at;
    at = neighborAt(at, row.outIf)!;
    label = row.outVci;
  }
  return { hops, error: "loop" };
}

/** Datagram forwarding state for comparison: one row per destination host at every switch. */
export const datagramRows = () => SWITCHES.length * HOSTS.length;

export function example(): Network {
  const r = setup({ circuits: [], next: 1 }, ["A", "S1", "S2", "S3", "B"], [3, 12, 5, 7]);
  if (!r.ok) throw new Error(r.why);
  return r.net;
}

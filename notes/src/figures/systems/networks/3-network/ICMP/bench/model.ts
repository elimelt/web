// The probe bench, free of the DOM. Every answer comes from bench.json, what
// h1 got back when record.py sent each of these probes down a real path.

import recorded from "../../../../../../../content/systems/networks/3-network/ICMP-experiments/bench.json" with { type: "json" };

export type Kind = "udp" | "echo";
export interface Probe {
  kind: Kind;
  ttl: number;
  size: number;
  df: boolean;
  /** The second path, whose router 2 sends no ICMP. */
  quiet: boolean;
}
export interface Answer {
  from: string;
  type: number;
  code: number;
  /** What the next link takes, in a "fragmentation needed". */
  mtu: number;
}
export interface Shot {
  probe: Probe;
  answer: Answer | null;
}

export const TTLS = recorded.ttls;
export const [MIN, MAX, STEP] = recorded.sizes;
export const SERVER = "10.0.3.1";
/** The routers in order, by the address each signs its errors with. */
export const ROUTERS = ["10.0.1.254", "10.0.12.2", "10.0.23.3"];
export const HOPS = ROUTERS.length + 1;

type Run = [number, number, [string, number, number, number] | null];
const answers = recorded.answers as unknown as Record<string, Run[]>;

export function answer(p: Probe): Answer | null {
  const runs = answers[`${p.kind} ${p.ttl} ${+p.df} ${+p.quiet}`];
  const run = runs.find(([from, to]) => p.size >= from && p.size <= to)![2];
  return run && { from: run[0], type: run[1], code: run[2], mtu: run[3] };
}

export const send = (probe: Probe): Shot => ({ probe, answer: answer(probe) });

/** How many links away the sender of an answer is. */
export const hop = (a: Answer): number => (a.from === SERVER ? HOPS : ROUTERS.indexOf(a.from) + 1);

/** The size a probe to the server arrives in when a narrow link had it cut. */
const NARROW = 1400;
const NARROW_QUIET = 1240;
const pieceSize = (p: Probe): number => 20 + Math.floor(((p.quiet ? NARROW_QUIET : NARROW) - 20) / 8) * 8;

/** What an error quotes: how many bytes, the length and TTL its copy of the header shows. */
export function quote(p: Probe, a: Answer): { bytes: number; length: number; ttl: number; piece: boolean } | null {
  if (a.type === 0) return null;
  const narrow = p.quiet ? NARROW_QUIET : NARROW;
  // Router 3 sees the pieces; the server puts them together before it complains.
  const piece = a.type === 11 && hop(a) === 3 && !p.df && p.size > narrow;
  const length = piece ? pieceSize(p) : p.size;
  return { bytes: Math.min(length, 576 - 28), length, ttl: p.ttl - hop(a) + 1, piece };
}

/** Whether a probe that arrived did so in pieces, which the server put together. */
export const cut = (p: Probe, a: Answer): boolean => hop(a) === HOPS && !p.df && p.size > (p.quiet ? NARROW_QUIET : NARROW);

/** What the shots so far have told: the routers' names, and which sizes fit whole. */
export interface Known {
  names: (string | null)[];
  /** [size, arrived], one for each probe that could only die of its size. */
  sizes: [number, boolean][];
  mtu: number | null;
}
export function learn(shots: Shot[]): Known {
  const known: Known = { names: ROUTERS.map(() => null), sizes: [], mtu: null };
  for (const { probe, answer: a } of shots) {
    if (a && a.from !== SERVER) known.names[hop(a) - 1] = a.from;
    if (a?.mtu) known.mtu = a.mtu;
    if (probe.df && probe.ttl >= HOPS) known.sizes.push([probe.size, a?.from === SERVER]);
  }
  return known;
}

/** The largest size known to fit and the smallest known not to. */
export function bracket(sizes: Known["sizes"]): [number | null, number | null] {
  const fits = sizes.filter((s) => s[1]).map((s) => s[0]);
  const not = sizes.filter((s) => !s[1]).map((s) => s[0]);
  return [fits.length ? Math.max(...fits) : null, not.length ? Math.min(...not) : null];
}

/**
 * The probes a phrase in the text asks for, such as "udp ttl=1,2,3 size=60",
 * "echo size=1500 df" or "size=780,1140 df quiet". TTL 64, 60 bytes and UDP
 * unless it says otherwise.
 */
export function parse(state: string): Probe[] {
  const words = state.split(/\s+/);
  const list = (name: string, or: number): number[] => {
    const word = words.find((w) => w.startsWith(`${name}=`));
    return word ? word.slice(name.length + 1).split(",").map(Number) : [or];
  };
  const base = { kind: (words.includes("echo") ? "echo" : "udp") as Kind, df: words.includes("df"), quiet: words.includes("quiet") };
  return list("ttl", 64).flatMap((ttl) => list("size", MIN).map((size) => ({ ...base, ttl, size })));
}

export const OPENING = "ttl=1,2,3,4";

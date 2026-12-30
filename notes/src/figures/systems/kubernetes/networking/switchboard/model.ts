// Twelve clients with one open connection each, and the pods behind a Service.
// Two things are kept apart, as the kernel keeps them: the rules (which pods a
// new connection may be sent to) and the connections (which pod each one got).

export interface Pod {
  /** Last number of its address, 10.250.2.id. */
  id: number;
  /** Is it in the rules? */
  listed: boolean;
}

export interface State {
  pods: Pod[];
  /** For each client, the pod its connection goes to, or null while it has none. */
  conns: (number | null)[];
  /** The next pod's id. */
  next: number;
  /** Clients whose connection was made by the last action. */
  moved: number[];
}

/** 32 random bits, like the kernel's get_random_u32(). */
export type Random = () => number;

export const CLIENTS = 12;
export const MAX_PODS = 6;
export const address = (id: number): string => `10.250.2.${id}`;

export function random(seed: number): Random {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

/** The thresholds of kube-proxy's rules for n pods: 1/n, 1/(n-1), ..., 1/2, always. */
export const thresholds = (n: number): number[] => Array.from({ length: n }, (_, i) => (i === n - 1 ? 2 ** 31 : Math.round(2 ** 31 / (n - i))));

/** Walks those rules, with a new random number at each, until one matches. */
export function throwDice(n: number, rnd: Random): number {
  return thresholds(n).findIndex((t, i) => i === n - 1 || (rnd() & 0x7fffffff) < t);
}

const listed = (s: State): Pod[] => s.pods.filter((p) => p.listed);

/** These clients connect: the first packet of each meets the rules as they are now. */
export function connect(s: State, clients: number[], rnd: Random): State {
  const ends = listed(s);
  const conns = [...s.conns];
  for (const c of clients) conns[c] = ends.length ? ends[throwDice(ends.length, rnd)].id : null;
  return { ...s, conns, moved: clients.filter((c) => conns[c] !== null) };
}

const waiting = (s: State): number[] => s.conns.flatMap((p, c) => (p === null ? [c] : []));
const clientsOf = (s: State, id: number): number[] => s.conns.flatMap((p, c) => (p === id ? [c] : []));

export function start(pods: number, conns: number[]): State {
  return { pods: Array.from({ length: pods }, (_, i) => ({ id: i + 1, listed: true })), conns, next: pods + 1, moved: [] };
}

/** A new pod is ready: it joins the rules. Only a client without a connection notices. */
export function add(s: State, rnd: Random): State {
  if (s.pods.length >= MAX_PODS) return { ...s, moved: [] };
  const grown = { ...s, pods: [...s.pods, { id: s.next, listed: true }], next: s.next + 1 };
  return connect(grown, waiting(grown), rnd);
}

/** The pod leaves the rules or comes back. It keeps running either way. */
export function list(s: State, id: number, on: boolean, rnd: Random): State {
  const t = { ...s, pods: s.pods.map((p) => (p.id === id ? { ...p, listed: on } : p)) };
  return connect(t, waiting(t), rnd);
}

/** The pod is deleted. Its clients' connections close and they connect again; then its replacement is ready. */
export function remove(s: State, id: number, rnd: Random): State {
  const at = s.pods.findIndex((p) => p.id === id);
  if (at < 0) return s;
  const gone = connect({ ...s, pods: s.pods.filter((p) => p.id !== id) }, clientsOf(s, id), rnd);
  const pods = [...gone.pods];
  pods.splice(at, 0, { id: s.next, listed: true });
  const t = { ...gone, pods, next: s.next + 1 };
  const again = waiting(t);
  return again.length ? connect(t, again, rnd) : t;
}

export const reconnect = (s: State, rnd: Random): State => connect(s, s.conns.map((_, c) => c), rnd);

/** One step of a rolling update: the new pod is ready first, then the old one is deleted. */
export function replace(s: State, id: number, rnd: Random): State {
  const at = s.pods.findIndex((p) => p.id === id);
  if (at < 0) return s;
  const pods = [...s.pods];
  pods.splice(at, 1, { id: s.next, listed: true });
  return connect({ ...s, pods, next: s.next + 1 }, clientsOf(s, id), rnd);
}

/** How many updates the average is taken over. */
export const RUNS = 4000;

/** The same rolling update, run many times from the same start: each new pod's mean load, in starting order. */
export function averageRoll(s: State, rnd: Random, runs = RUNS): number[] {
  const sum = s.pods.map(() => 0);
  for (let r = 0; r < runs; r++) {
    let t = s;
    for (const p of s.pods) t = replace(t, p.id, rnd);
    sum.forEach((_, i) => (sum[i] += load(t, s.next + i)));
  }
  return sum.map((x) => x / runs);
}

export const load = (s: State, id: number): number => clientsOf(s, id).length;

/** The state the page opens with: the pod the held connection's experiment took out, still busy. */
export const opening = (): State => {
  const s = start(3, [1, 3, 2, 1, 1, 3, 2, 2, 3, 1, 2, 3]);
  return { ...s, pods: s.pods.map((p) => (p.id === 2 ? { ...p, listed: false } : p)) };
};

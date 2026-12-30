// The reader as a resolver. Every reply is one that NSD gave to that question
// at that address (replies.json, recorded by DNS-experiments/record.py); only
// the cache, the clock and the bookkeeping are computed here.

import replies from "../../../../../../../content/systems/networks/5-application/DNS-experiments/replies.json" with { type: "json" };

/** Owner, seconds it may be kept, type, data. */
export type Rec = [name: string, ttl: number, type: string, data: string];

export interface Reply {
  rcode: string;
  aa: boolean;
  answer: Rec[];
  authority: Rec[];
  additional: Rec[];
}

const REPLIES = replies as unknown as Record<string, Record<string, Reply>>;

export const JOBS = ["www.example.com.", "mail.example.com.", "shop.example.com.", "www.example.org.", "wwww.example.com.", "example.com."];

export type Meaning = "referral" | "no-address" | "answer" | "alias" | "no-name" | "no-data" | "refused";

export function meaning(r: Reply): Meaning {
  if (r.rcode === "REFUSED") return "refused";
  if (r.rcode === "NXDOMAIN") return "no-name";
  if (r.answer.length) return r.answer.at(-1)![2] === "CNAME" ? "alias" : "answer";
  if (r.authority.some((x) => x[2] === "NS")) return r.additional.length ? "referral" : "no-address";
  return "no-data";
}

export interface Kept {
  name: string;
  type: string;
  data: string;
  until: number;
}

export interface Sent {
  /** The zone whose row was pressed. */
  zone: string;
  server: string;
  name: string;
  reply: Reply;
  /** False if the reply held nothing the cache didn't have. */
  news: boolean;
}

export interface State {
  now: number;
  cache: Map<string, Kept>;
  /** What is being looked up, and above it the names needed to get there. */
  job: string;
  questions: string[];
  sent: Sent[];
  /** Fewest queries for this job from where it began. */
  best: number;
  /** Set once the job is settled: an address, or null if there is none. */
  result?: string | null;
}

const key = (name: string, type: string) => `${name} ${type}`;
export const parent = (name: string): string => name.slice(name.indexOf(".") + 1) || ".";

export function get(s: Pick<State, "cache" | "now">, name: string, type: string): Kept | undefined {
  const k = s.cache.get(key(name, type));
  return k && s.now < k.until ? k : undefined;
}

export function fresh(): State {
  const cache = new Map<string, Kept>();
  // The hint a resolver is installed with.
  cache.set(key(".", "NS"), { name: ".", type: "NS", data: "a.root-servers.net.", until: Infinity });
  cache.set(key("a.root-servers.net.", "A"), { name: "a.root-servers.net.", type: "A", data: "198.41.0.4", until: Infinity });
  return start({ now: 0, cache, job: "", questions: [], sent: [], best: 0 }, JOBS[0]);
}

const copy = (s: State): State => ({ ...s, cache: new Map(s.cache), questions: [...s.questions], sent: [...s.sent] });

/** Follows what the cache already settles: an address, an alias, a "no". */
function settle(s: State): State {
  while (s.questions.length) {
    const name = s.questions.at(-1)!;
    const address = get(s, name, "A");
    const alias = get(s, name, "CNAME");
    const none = get(s, name, "NONE");
    if (!address && !alias && !none) return s;
    if (!address && !none) s.questions[s.questions.length - 1] = alias!.data;
    else {
      s.questions.pop();
      if (!s.questions.length) s.result = address?.data ?? null;
    }
  }
  return s;
}

export function start(from: State, job: string): State {
  const s = settle({ ...copy(from), job, questions: [job], sent: [], best: 0, result: undefined });
  s.best = finish(s).sent.length;
  return s;
}

export interface Zone {
  zone: string;
  server: string;
  address?: string;
  until: number;
}

/** The zones whose servers are known, from the root down. */
export function zones(s: State): Zone[] {
  return [...s.cache.values()]
    .filter((k) => k.type === "NS" && s.now < k.until)
    .map((k) => ({ zone: k.name, server: k.data, address: get(s, k.data, "A")?.data, until: k.until }));
}

/** What has been learnt about names, other than how to reach a server. */
export function answers(s: State): Kept[] {
  const servers = new Set([...s.cache.values()].filter((k) => k.type === "NS").map((k) => k.data));
  return [...s.cache.values()].filter((k) => k.type !== "NS" && s.now < k.until && !servers.has(k.name));
}

/** Asks the server of a known zone, or first goes looking for its address. */
export function ask(from: State, zone: string): State {
  const z = zones(from).find((x) => x.zone === zone);
  if (!z || !from.questions.length) return from;
  const s = copy(from);
  if (!z.address) {
    if (!s.questions.includes(z.server)) s.questions.push(z.server);
    return s;
  }
  const name = s.questions.at(-1)!;
  const reply = REPLIES[z.address][name];
  let news = false;
  const keep = (n: string, ttl: number, type: string, data: string) => {
    news ||= !get(s, n, type);
    s.cache.set(key(n, type), { name: n, type, data, until: s.now + ttl });
  };
  for (const [n, ttl, type, data] of [...reply.answer, ...reply.authority, ...reply.additional]) {
    // "There is none" is kept too, for the time the zone's SOA record gives.
    if (type === "SOA") keep(name, Math.min(ttl, Number(data.split(" ").at(-1))), "NONE", n);
    else keep(n, ttl, type, data);
  }
  s.sent.push({ zone, server: z.address, name, reply, news });
  return settle(s);
}

/** Whom a resolver would ask: the closest zone above the name that it knows. */
export function next(s: State): string {
  let zone = s.questions.at(-1)!;
  while (!get(s, zone, "NS")) zone = parent(zone);
  return zone;
}

export function finish(s: State): State {
  while (s.questions.length) s = ask(s, next(s));
  return s;
}

export function wait(from: State, seconds: number): State {
  const s = copy(from);
  s.now += seconds;
  return s;
}

/** Seconds in words, rounded down to one unit: hours until there are two days. */
export function span(t: number): string {
  const [n, unit] = t >= 172800 ? [t / 86400, "day"] : t >= 3600 ? [t / 3600, "hour"] : t >= 60 ? [t / 60, "minute"] : [t, "second"];
  const k = Math.floor(n);
  return `${k} ${unit}${k === 1 ? "" : "s"}`;
}

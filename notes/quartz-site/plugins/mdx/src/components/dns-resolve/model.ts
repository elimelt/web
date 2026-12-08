// An iterative DNS resolver with a TTL cache, run on seven small zones. No DOM
// access, so the tests and render.ts run it in Node.
//
// The zones copy the zone files in the note's experiments directory
// (development-of-the-dns-experiments/zones). Each server holds one zone and
// answers as RFC 1034 section 4.3.2 describes for a server without a cache: a
// referral (NS and glue) for a name below a delegation, the record or CNAME
// for a name that exists, NODATA for a name without the type, NXDOMAIN
// otherwise. A negative answer may be cached for min(SOA TTL, SOA MINIMUM)
// seconds (RFC 2308 section 5).
//
// The resolver starts from the root hint, follows referrals and CNAMEs, and
// asks only for A records. Its cache keeps referrals (NS with glue), answers
// and, in mode "full", negative answers. Time stands still during a lookup and
// jumps to the next lookup's start time between lookups. A stub in front of
// the resolver applies a search list the way glibc does (the note's
// search_list.py records glibc's order).

export type Mode = "none" | "positive" | "full";
export const MODES: Mode[] = ["none", "positive", "full"];
export const MODE_LABEL: Record<Mode, string> = {
  none: "no cache",
  positive: "positive answers only",
  full: "positive and negative answers",
};

export type RType = "SOA" | "NS" | "A" | "CNAME";

export interface Rec {
  name: string;
  ttl: number;
  type: RType;
  data: string;
}

export interface Zone {
  origin: string;
  /** The server's address (documentation ranges of RFC 5737, and the root hint). */
  server: string;
  records: Rec[];
}

const soa = (name: string, ttl: number, data: string): Rec => ({ name, ttl, type: "SOA", data });
const rr = (name: string, ttl: number, type: RType, data: string): Rec => ({ name, ttl, type, data });

const tld = (t: string, n: number): Zone => ({
  origin: `${t}.`,
  server: `192.0.2.${n}`,
  records: [
    soa(`${t}.`, 900, `ns1.nic.${t}. hostmaster.nic.${t}. 1 1800 900 604800 86400`),
    rr(`${t}.`, 172800, "NS", `ns1.nic.${t}.`),
    rr(`ns1.nic.${t}.`, 172800, "A", `192.0.2.${n}`),
    rr(`example.${t}.`, 172800, "NS", `ns1.example.${t}.`),
    rr(`ns1.example.${t}.`, 172800, "A", `198.51.100.${n}`),
  ],
});

export const ROOT_HINT = { name: "a.root-servers.net.", address: "198.41.0.4" };

export const ZONES: Zone[] = [
  {
    origin: ".",
    server: ROOT_HINT.address,
    records: [
      soa(".", 86400, "a.root-servers.net. nstld.example. 1 1800 900 604800 86400"),
      rr(".", 518400, "NS", "a.root-servers.net."),
      rr("a.root-servers.net.", 518400, "A", "198.41.0.4"),
      rr("com.", 172800, "NS", "ns1.nic.com."),
      rr("ns1.nic.com.", 172800, "A", "192.0.2.1"),
      rr("net.", 172800, "NS", "ns1.nic.net."),
      rr("ns1.nic.net.", 172800, "A", "192.0.2.2"),
      rr("org.", 172800, "NS", "ns1.nic.org."),
      rr("ns1.nic.org.", 172800, "A", "192.0.2.3"),
    ],
  },
  tld("com", 1),
  tld("net", 2),
  tld("org", 3),
  {
    origin: "example.com.",
    server: "198.51.100.1",
    records: [
      soa("example.com.", 3600, "ns1.example.com. hostmaster.example.com. 1 7200 900 1209600 900"),
      rr("example.com.", 86400, "NS", "ns1.example.com."),
      rr("ns1.example.com.", 86400, "A", "198.51.100.1"),
      rr("www.example.com.", 3600, "CNAME", "www.example.net."),
      rr("mail.example.com.", 3600, "A", "203.0.113.25"),
      rr("intranet.example.com.", 3600, "A", "203.0.113.30"),
    ],
  },
  {
    origin: "example.net.",
    server: "198.51.100.2",
    records: [
      soa("example.net.", 3600, "ns1.example.net. hostmaster.example.net. 1 7200 900 1209600 600"),
      rr("example.net.", 86400, "NS", "ns1.example.net."),
      rr("ns1.example.net.", 86400, "A", "198.51.100.2"),
      rr("www.example.net.", 300, "A", "203.0.113.80"),
    ],
  },
  {
    origin: "example.org.",
    server: "198.51.100.3",
    records: [
      soa("example.org.", 3600, "ns1.example.org. hostmaster.example.org. 1 7200 900 1209600 900"),
      rr("example.org.", 86400, "NS", "ns1.example.org."),
      rr("ns1.example.org.", 86400, "A", "198.51.100.3"),
      rr("www.example.org.", 3600, "A", "203.0.113.90"),
    ],
  },
];

const zoneByServer = new Map(ZONES.map((z) => [z.server, z]));

/** True when `name` equals `origin` or lies below it (absolute names). */
export function isSubdomain(name: string, origin: string): boolean {
  return origin === "." || name === origin || name.endsWith(`.${origin}`);
}

/** The names from `name` up to, but not including, `origin`, nearest the apex first. */
function below(name: string, origin: string): string[] {
  const out: string[] = [];
  let n = name;
  while (n !== origin && n !== ".") {
    out.unshift(n);
    n = parent(n);
  }
  return out;
}

export function parent(name: string): string {
  const i = name.indexOf(".");
  return i === name.length - 1 ? "." : name.slice(i + 1);
}

export type Response =
  | { kind: "referral"; child: string; ns: string; glue: string; ttl: number }
  | { kind: "answer"; records: Rec[] }
  | { kind: "nxdomain" | "nodata"; ttl: number };

/** What the server holding `zone` answers to an A query for `qname`. */
export function answer(zone: Zone, qname: string): Response {
  const find = (name: string, type: RType) => zone.records.find((r) => r.name === name && r.type === type);
  for (const node of below(qname, zone.origin)) {
    const ns = find(node, "NS");
    if (ns) {
      const glue = find(ns.data, "A")!;
      return { kind: "referral", child: node, ns: ns.data, glue: glue.data, ttl: ns.ttl };
    }
  }
  const s = find(zone.origin, "SOA")!;
  const negTtl = Math.min(s.ttl, Number(s.data.split(" ").pop()));
  const out: Rec[] = [];
  let name = qname;
  for (;;) {
    const exists = zone.records.some((r) => isSubdomain(r.name, name));
    if (!exists) return out.length ? { kind: "answer", records: out } : { kind: "nxdomain", ttl: negTtl };
    const cname = find(name, "CNAME");
    if (cname) {
      out.push(cname);
      if (isSubdomain(cname.data, zone.origin)) {
        name = cname.data;
        continue;
      }
      return { kind: "answer", records: out };
    }
    const a = find(name, "A");
    if (!a) return out.length ? { kind: "answer", records: out } : { kind: "nodata", ttl: negTtl };
    out.push(a);
    return { kind: "answer", records: out };
  }
}

/** A cache entry. Keys are "NS name", "A name", "CNAME name" and "neg name". */
export interface Entry {
  key: string;
  kind: "NS" | "A" | "CNAME" | "neg";
  name: string;
  /** NS: "host address"; A: the address; CNAME: the target; neg: "nxdomain" or "nodata". */
  value: string;
  expires: number;
}

export type Event =
  | {
      kind: "query";
      zone: string;
      server: string;
      name: string;
      response: Response;
      /** Keys of the entries this response added to the cache. */
      stored: string[];
    }
  | { kind: "hit"; name: string; entry: Entry };

export interface Lookup {
  t: number;
  name: string;
}

export interface Scenario {
  lookups: Lookup[];
  search: string[];
  ndots: number;
}

export const SCENARIOS: Record<string, Scenario> = {
  referrals: {
    search: [],
    ndots: 1,
    lookups: [
      { t: 0, name: "www.example.com." },
      { t: 30, name: "mail.example.com." },
      { t: 60, name: "www.example.org." },
      { t: 90, name: "www.example.com." },
      { t: 400, name: "www.example.com." },
      { t: 4000, name: "www.example.com." },
    ],
  },
  negative: {
    search: ["corp.example.com", "example.com"],
    ndots: 1,
    lookups: [
      { t: 0, name: "intranet" },
      { t: 20, name: "intranet" },
      { t: 40, name: "wwww.example.com" },
      { t: 60, name: "wwww.example.com" },
      { t: 80, name: "printr" },
      { t: 1000, name: "intranet" },
    ],
  },
};

export const presetKey = (v: unknown): string => (typeof v === "string" && v in SCENARIOS ? v : "referrals");

/** The names glibc's stub resolver tries for `name`, in order. */
export function candidates(name: string, search: string[], ndots: number): string[] {
  if (name.endsWith(".")) return [name];
  const absolute = `${name}.`;
  const expanded = search.map((d) => `${name}.${d}.`);
  const dots = name.split(".").length - 1;
  return dots >= ndots ? [absolute, ...expanded] : [...expanded, absolute];
}

/** One frame of the stepper: the state after `event` (or the start, with no event). */
export interface Frame {
  /** Index of the lookup in progress; -1 before the first. */
  lookup: number;
  t: number;
  /** The name the stub is trying. */
  tryName: string;
  event: Event | null;
  /** True for the last event of a try that failed, when the stub moves to the next name. */
  nextTry: boolean;
  /** Set on the last event of a lookup: the name that resolved and its address, or null. */
  result: { name: string; address: string } | null | undefined;
  /** Persistent cache entries valid at time t, sorted by key. */
  cache: Entry[];
  /** Queries sent by this lookup up to this frame, as the zones they went to, in order. */
  lookupQueries: string[];
  /** Keys of the cache entries this lookup has used up to this frame, in order. */
  lookupHits: string[];
  queries: number;
  nxdomain: number;
}

export interface Run {
  scenario: Scenario;
  mode: Mode;
  frames: Frame[];
  queries: number;
  nxdomain: number;
}

export function simulate(scenario: Scenario, mode: Mode): Run {
  const cache = new Map<string, Entry>();
  const frames: Frame[] = [];
  let queries = 0;
  let nxdomain = 0;
  const live = (t: number): Entry[] =>
    [...cache.values()].filter((e) => t < e.expires).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  frames.push({ lookup: -1, t: 0, tryName: "", event: null, nextTry: false, result: undefined, cache: [], lookupQueries: [], lookupHits: [], queries: 0, nxdomain: 0 });

  scenario.lookups.forEach((lk, li) => {
    const t = lk.t;
    for (const [k, e] of cache) if (t >= e.expires) cache.delete(k);
    const lookupQueries: string[] = [];
    const lookupHits: string[] = [];
    const tries = candidates(lk.name, scenario.search, scenario.ndots);
    let result: { name: string; address: string } | null = null;
    tries.forEach((tryName, ti) => {
      if (result) return;
      // In mode "none" a scratch store lives for one resolution only.
      const store = mode === "none" ? new Map<string, Entry>() : cache;
      const get = (key: string): Entry | undefined => {
        const e = store.get(key);
        return e && t < e.expires ? e : undefined;
      };
      const put = (e: Entry) => store.set(e.key, e);
      const emit = (event: Event) => {
        frames.push({
          lookup: li,
          t,
          tryName,
          event,
          nextTry: false,
          result: undefined,
          cache: live(t),
          lookupQueries: [...lookupQueries],
          lookupHits: [...lookupHits],
          queries,
          nxdomain,
        });
      };
      let name = tryName;
      let outcome: "answer" | "nxdomain" | "nodata" | null = null;
      for (let guard = 0; guard < 16 && !outcome; guard++) {
        const hit = get(`neg ${name}`) ?? get(`A ${name}`) ?? get(`CNAME ${name}`);
        if (hit) {
          lookupHits.push(hit.key);
          emit({ kind: "hit", name, entry: hit });
          if (hit.kind === "neg") outcome = hit.value as "nxdomain" | "nodata";
          else if (hit.kind === "A") {
            outcome = "answer";
            result = { name: tryName, address: hit.value };
          } else name = hit.value;
          continue;
        }
        let zone = ZONES[0];
        for (let n = name; n !== "."; n = parent(n)) {
          const d = get(`NS ${n}`);
          if (d) {
            zone = zoneByServer.get(d.value.split(" ")[1])!;
            break;
          }
        }
        const qname = name;
        const response = answer(zone, qname);
        const stored: string[] = [];
        const store1 = (e: Entry) => {
          put(e);
          if (mode !== "none") stored.push(e.key);
        };
        queries++;
        lookupQueries.push(zone.origin);
        if (response.kind === "referral") {
          store1({ key: `NS ${response.child}`, kind: "NS", name: response.child, value: `${response.ns} ${response.glue}`, expires: t + response.ttl });
        } else if (response.kind === "answer") {
          for (const r of response.records)
            store1({ key: `${r.type} ${r.name}`, kind: r.type as "A" | "CNAME", name: r.name, value: r.data, expires: t + r.ttl });
          const last = response.records[response.records.length - 1];
          if (last.type === "A") {
            outcome = "answer";
            result = { name: tryName, address: last.data };
          } else name = last.data;
        } else {
          if (response.kind === "nxdomain") nxdomain++;
          if (mode === "full") store1({ key: `neg ${qname}`, kind: "neg", name: qname, value: response.kind, expires: t + response.ttl });
          outcome = response.kind;
        }
        emit({ kind: "query", zone: zone.origin, server: zone.server, name: qname, response, stored });
      }
      if (!result && ti < tries.length - 1) frames[frames.length - 1].nextTry = true;
    });
    frames[frames.length - 1].result = result;
  });
  return { scenario, mode, frames, queries, nxdomain };
}

/** Index of the first frame of lookup `li` (0 for li < 0). */
export function lookupStart(run: Run, li: number): number {
  if (li < 0) return 0;
  const k = run.frames.findIndex((f) => f.lookup === li);
  return k < 0 ? 0 : k;
}

/** Index of the last frame of lookup `li` (0 for li < 0). */
export function lookupEnd(run: Run, li: number): number {
  if (li < 0) return 0;
  let k = 0;
  run.frames.forEach((f, i) => {
    if (f.lookup === li) k = i;
  });
  return k;
}

/** "2d 0h", "1h 05m", "14m 40s", "40s". */
export function fmtTtl(s: number): string {
  if (s >= 86400) return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;
  if (s >= 60) return s % 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s` : `${s / 60}m`;
  return `${s}s`;
}

/** A name for display: no trailing dot, except the root. */
export const show = (name: string): string => (name === "." ? "." : name.replace(/\.$/, ""));

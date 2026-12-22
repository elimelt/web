// HTTP caching through a chain of caches, free of the DOM: the browser's
// private cache, a shared forward proxy, a CDN edge and the origin. Each cache
// follows RFC 9111 for one response header, Cache-Control:
//
// - no-store: no cache stores the response (§5.2.2.5);
// - private: shared caches do not store it (§5.2.2.7);
// - s-maxage overrides max-age in shared caches (§5.2.2.10), and max-age sets
//   the freshness lifetime otherwise (§5.2.2.1); with neither, the lifetime is
//   0, since the simulated origin sends no Expires or Last-Modified header and
//   so permits no heuristic freshness (§4.2.2);
// - no-cache lets a cache store the response but not use it without
//   revalidating it first (§5.2.2.4).
//
// A cache serves a stored response while its age is below the lifetime. Age
// counts from when the origin generated the response, so a response that sat
// in the edge for 50 s reaches the browser 50 s old (§4.2.3). A stale or
// no-cache entry is revalidated with a conditional request; the objects never
// change, so every revalidation ends in 304 Not Modified from the first cache
// upstream that holds a fresh copy, or from the origin. A 304 refreshes the
// entry with the age of the response that answered it.

export interface Directives {
  maxAge: number | null;
  sMaxage: number | null;
  priv: boolean;
  noCache: boolean;
  noStore: boolean;
  /** Directives that were not understood or had invalid values. */
  ignored: string[];
}

/** Parses a Cache-Control field value (RFC 9111 §5.2): comma-separated, case-insensitive names. */
export function parse(header: string): Directives {
  const d: Directives = { maxAge: null, sMaxage: null, priv: false, noCache: false, noStore: false, ignored: [] };
  for (const raw of header.split(",")) {
    const item = raw.trim();
    if (!item) continue;
    const eq = item.indexOf("=");
    const name = (eq < 0 ? item : item.slice(0, eq)).trim().toLowerCase();
    let value = eq < 0 ? null : item.slice(eq + 1).trim();
    if (value && value.startsWith('"') && value.endsWith('"') && value.length >= 2) value = value.slice(1, -1);
    const seconds = value !== null && /^\d+$/.test(value) ? Number(value) : null;
    if (name === "max-age" || name === "s-maxage") {
      // An invalid delta-seconds value makes the response stale (§1.2.2, §4.2.1).
      const v = seconds ?? 0;
      if (seconds === null) d.ignored.push(item);
      if (name === "max-age") d.maxAge = v;
      else d.sMaxage = v;
    } else if (name === "private") d.priv = true;
    else if (name === "no-cache") d.noCache = true;
    else if (name === "no-store") d.noStore = true;
    else if (name !== "public" && name !== "must-revalidate" && name !== "proxy-revalidate" && name !== "immutable") d.ignored.push(item);
  }
  return d;
}

export type Kind = "browser" | "proxy" | "edge";

export interface Policy {
  stores: boolean;
  /** Seconds a stored response stays fresh; 0 means every use revalidates. */
  lifetime: number;
  why: string;
}

export function policy(d: Directives, kind: Kind): Policy {
  const shared = kind !== "browser";
  if (d.noStore) return { stores: false, lifetime: 0, why: "no-store" };
  if (shared && d.priv) return { stores: false, lifetime: 0, why: "private" };
  if (d.noCache) return { stores: true, lifetime: 0, why: "no-cache" };
  if (shared && d.sMaxage !== null) return { stores: true, lifetime: d.sMaxage, why: "s-maxage" };
  if (d.maxAge !== null) return { stores: true, lifetime: d.maxAge, why: "max-age" };
  return { stores: true, lifetime: 0, why: "no lifetime" };
}

export interface Req {
  t: number;
  client: number;
  object: number;
}

export interface TraceSpec {
  seed: number;
  requests: number;
  clients: number;
  proxies: number;
  objects: number;
  /** Zipf exponent of object popularity. */
  s: number;
  seconds: number;
}

export const SPEC: TraceSpec = { seed: 461, requests: 4000, clients: 60, proxies: 4, objects: 400, s: 1, seconds: 86400 };

/** The same generator as src/shared/random.ts, inlined so the test's Python port has one thing to copy. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A day of requests: uniform arrival times, uniform clients, Zipf-distributed objects. */
export function trace(spec: TraceSpec = SPEC): Req[] {
  const rng = mulberry32(spec.seed);
  const cum: number[] = [];
  let total = 0;
  for (let k = 1; k <= spec.objects; k++) {
    total += 1 / Math.pow(k, spec.s);
    cum.push(total);
  }
  const out: Req[] = [];
  for (let i = 0; i < spec.requests; i++) {
    const t = rng() * spec.seconds;
    const client = Math.floor(rng() * spec.clients);
    const u = rng() * total;
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] > u) hi = mid;
      else lo = mid + 1;
    }
    out.push({ t, client, object: lo });
  }
  return out.sort((a, b) => a.t - b.t);
}

export interface Rtt {
  proxy: number;
  edge: number;
  origin: number;
}

/**
 * Time to first byte when a given tier answers, on connections already open:
 * one round trip to the answering tier. The edge (10 ms) and origin (150 ms)
 * are the note's figures; the proxy's 2 ms is an assumption for a proxy on
 * the client's network. An edge that forwards adds its own round trip to the
 * origin (150 ms) to the client's 10 ms.
 */
export const RTT: Rtt = { proxy: 2, edge: 10, origin: 150 };

export interface TierCount {
  hits: number;
  revalidated: number;
  misses: number;
}

export interface Result {
  browser: TierCount;
  proxy: TierCount;
  edge: TierCount;
  origin: { full: number; notModified: number };
  /** Mean time to first byte, ms. */
  ttfb: number;
  requests: number;
}

export interface Options {
  /** Proxies see HTTPS only as a tunnel, so they cache nothing. */
  https: boolean;
  proxies: number;
  rtt: Rtt;
}

const zero = (): TierCount => ({ hits: 0, revalidated: 0, misses: 0 });

export function simulate(header: string, reqs: Req[], opts: Options = { https: false, proxies: SPEC.proxies, rtt: RTT }): Result {
  const d = parse(header);
  const browserP = policy(d, "browser");
  const proxyP = policy(d, "proxy");
  const edgeP = policy(d, "edge");
  const browsers = new Map<number, Map<number, number>>();
  const proxies = new Map<number, Map<number, number>>();
  const edge = new Map<number, number>();
  const res: Result = { browser: zero(), proxy: zero(), edge: zero(), origin: { full: 0, notModified: 0 }, ttfb: 0, requests: reqs.length };
  const at = (m: Map<number, Map<number, number>>, k: number) => {
    let c = m.get(k);
    if (!c) m.set(k, (c = new Map()));
    return c;
  };
  const latency = { browser: 0, proxy: opts.rtt.proxy, edge: opts.rtt.edge, origin: opts.rtt.edge + opts.rtt.origin };
  let sum = 0;
  for (const r of reqs) {
    // Tiers in the order the request meets them; each returns the time the
    // origin generated the response it delivers ("born").
    type Tier = { name: "browser" | "proxy" | "edge"; store: Map<number, number>; p: Policy; count: TierCount };
    const tiers: Tier[] = [{ name: "browser", store: at(browsers, r.client), p: browserP, count: res.browser }];
    if (!opts.https) tiers.push({ name: "proxy", store: at(proxies, r.client % opts.proxies), p: proxyP, count: res.proxy });
    tiers.push({ name: "edge", store: edge, p: edgeP, count: res.edge });
    let deepest: keyof typeof latency = "browser";
    const fetch = (level: number, conditional: boolean): number => {
      if (level === tiers.length) {
        deepest = "origin";
        if (conditional) res.origin.notModified++;
        else res.origin.full++;
        return r.t;
      }
      const tier = tiers[level];
      if (level > 0 && deepest !== "origin") deepest = tier.name;
      const born = tier.store.get(r.object);
      if (born !== undefined && r.t - born < tier.p.lifetime) {
        tier.count.hits++;
        return born;
      }
      if (born !== undefined) {
        tier.count.revalidated++;
        const fresh = fetch(level + 1, true);
        tier.store.set(r.object, fresh);
        return fresh;
      }
      tier.count.misses++;
      // A cache that holds nothing forwards a client's conditional request
      // as it is, and has no body to store if a 304 comes back.
      const got = fetch(level + 1, conditional);
      if (tier.p.stores && !conditional) tier.store.set(r.object, got);
      return got;
    };
    fetch(0, false);
    sum += latency[deepest];
  }
  res.ttfb = reqs.length ? sum / reqs.length : 0;
  return res;
}

export const PRESETS = ["max-age=60, s-maxage=86400", "max-age=3600", "private, max-age=600", "no-cache", "no-store"];

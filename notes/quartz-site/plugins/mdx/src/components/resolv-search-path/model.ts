// The resolv-search-path figure's model: glibc's stub resolver search
// (__res_context_search in resolv/res_query.c, glibc 2.39) as getaddrinfo()
// drives it for an unspecified address family, sending an A and an AAAA
// query for each candidate name. A candidate succeeds when either query
// returns an answer; NXDOMAIN moves on to the next candidate, as does a name
// that exists with no address records (NODATA). Free of the DOM, so the
// build, the browser and the tests compute the same queries.

export interface Conf {
  ndots: number;
  search: string[];
}

/** What the DNS server holds: an absolute name (with its trailing dot) and the record types it has. */
export type Zone = Record<string, { a: boolean; aaaa: boolean }>;

export type Rcode = "answer" | "nodata" | "nxdomain";

export interface Query {
  /** The absolute name sent, with its trailing dot. */
  name: string;
  /** Why this candidate was tried. */
  via: "as-is" | "search";
  domain: string | null;
  a: Rcode;
  aaaa: Rcode;
}

export interface Lookup {
  queries: Query[];
  /** The absolute name that answered, or null if the lookup failed. */
  found: string | null;
  error: "" | "NXDOMAIN" | "NODATA" | "invalid";
  dots: number;
  trailingDot: boolean;
  /** True when the name as written is tried before the search list. */
  asIsFirst: boolean;
  searched: boolean;
}

/** glibc clamps ndots to RES_MAXNDOTS. */
export const MAX_NDOTS = 15;
export const MAX_SEARCH = 8;

/** The resolv.conf the kubelet writes for a ClusterFirst pod in "default", with one node search domain. */
export const KUBELET_CONF: Conf = {
  ndots: 5,
  search: ["default.svc.cluster.local", "svc.cluster.local", "cluster.local", "corp.example"],
};

/** The names the recording stub server answered (networking-experiments/dnsstub.py). */
export const STUB_ZONE: Zone = {
  "web.default.svc.cluster.local.": { a: true, aaaa: false },
  "api.example.org.": { a: true, aaaa: false },
};

/** The figure's zone: the stub's names and one more Service in another namespace. */
export const ZONE: Zone = {
  ...STUB_ZONE,
  "db.prod.svc.cluster.local.": { a: true, aaaa: false },
};

const LABEL = /^[A-Za-z0-9_](?:[A-Za-z0-9_-]{0,61}[A-Za-z0-9_])?$/;

/** A hostname the resolver will accept: dot-separated labels, at most one trailing dot. */
export function valid(name: string): boolean {
  if (!name || name.length > 253) return false;
  const body = name.endsWith(".") ? name.slice(0, -1) : name;
  return body.length > 0 && body.split(".").every((l) => LABEL.test(l));
}

/** Search domains as glibc reads them from a "search" line: whitespace-separated, at most MAX_SEARCH here. */
export function parseSearch(line: string): string[] {
  return line
    .split(/\s+/)
    .map((d) => d.trim())
    .filter(Boolean)
    .slice(0, MAX_SEARCH);
}

const absolute = (name: string, domain: string | null): string => {
  const base = name.endsWith(".") ? name.slice(0, -1) : name;
  if (domain === null) return `${base}.`;
  const d = domain.replace(/^\./, "").replace(/\.$/, "");
  return d ? `${base}.${d}.` : `${base}.`;
};

function ask(zone: Zone, name: string): { a: Rcode; aaaa: Rcode } {
  const rec = zone[name.toLowerCase()];
  if (!rec) return { a: "nxdomain", aaaa: "nxdomain" };
  return { a: rec.a ? "answer" : "nodata", aaaa: rec.aaaa ? "answer" : "nodata" };
}

export function lookup(name: string, conf: Conf, zone: Zone = ZONE): Lookup {
  const trimmed = name.trim();
  const dots = [...trimmed].filter((c) => c === ".").length;
  const trailingDot = trimmed.endsWith(".");
  const out: Lookup = { queries: [], found: null, error: "", dots, trailingDot, asIsFirst: false, searched: false };
  if (!valid(trimmed)) return { ...out, error: "invalid" };
  const ndots = Math.min(MAX_NDOTS, Math.max(0, Math.floor(conf.ndots)));
  let gotNodata = false;
  let triedAsIs = false;
  /** h_errno of a first, as-is attempt, which glibc reports in preference to later ones. */
  let savedErr: Lookup["error"] = "";
  let rootOnList = false;

  const tryName = (domain: string | null, via: Query["via"]): boolean => {
    const q = absolute(trimmed, domain);
    const r = ask(zone, q);
    out.queries.push({ name: q, via, domain, ...r });
    if (r.a === "answer" || r.aaaa === "answer") {
      out.found = q;
      return true;
    }
    if (r.a === "nodata" || r.aaaa === "nodata") gotNodata = true;
    out.error = r.a === "nodata" || r.aaaa === "nodata" ? "NODATA" : "NXDOMAIN";
    return false;
  };

  if (dots >= ndots || trailingDot) {
    out.asIsFirst = true;
    if (tryName(null, "as-is") || trailingDot) return out;
    savedErr = out.error;
    triedAsIs = true;
  }
  // RES_DEFNAMES and RES_DNSRCH are both on by default.
  if (!trailingDot) {
    for (const raw of conf.search) {
      const domain = raw.replace(/^\./, "");
      out.searched = true;
      if (domain === "" || domain === ".") rootOnList = true;
      if (tryName(domain, "search")) {
        out.error = "";
        return out;
      }
    }
  }
  if (!(triedAsIs || rootOnList)) {
    if (tryName(null, "as-is")) {
      out.error = "";
      return out;
    }
  }
  out.error = savedErr || (gotNodata ? "NODATA" : "NXDOMAIN");
  return out;
}

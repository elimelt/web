// Three zone files, the authoritative servers that hold them and an iterative
// resolver, free of the DOM.
//
// A server answers from its one zone as RFC 1034 section 4.3.2 describes for a
// server that does not recurse: REFUSED for a name outside its zone; a
// referral (the NS records at the highest zone cut above the name, with any
// address records the zone holds for those name servers) for a name at or
// below a cut; otherwise an authoritative answer, following CNAMEs that stay
// inside its own data, NODATA when the name exists without the type, and
// NXDOMAIN when the name does not exist.
//
// The resolver follows section 5.3.3. It starts at the root server and sends
// each query to the servers of the closest zone it knows, in NS-record order.
// A referral must lead to a zone strictly below the current one and above the
// query name, or the server is lame. Glue is accepted only for names inside
// the referring zone (a bailiwick check against spoofed glue). A name server
// without usable glue is looked up with a separate resolution, unless its name
// lies inside the zone it serves, which no lookup can reach without glue. A
// CNAME that leaves the answering server's data restarts resolution at the
// root for its target; a repeated name is a loop. Each failure moves on to
// the next server; when none is left the answer is SERVFAIL. There is no
// cache, so every lookup walks from the root.

export type RType = "A" | "AAAA" | "NS" | "CNAME" | "MX";
export const TYPES: RType[] = ["A", "AAAA", "NS", "CNAME", "MX"];

export interface Rec {
  name: string;
  type: RType;
  data: string;
}

export interface Zone {
  origin: string;
  /** The server that holds this zone. */
  server: { name: string; addr: string };
  records: Rec[];
}

export const ROOT_HINT = { name: "a.root-servers.net.", addr: "198.41.0.4" };

const r = (name: string, type: RType, data: string): Rec => ({ name, type, data });

export function defaultZones(): Zone[] {
  return [
    {
      origin: ".",
      server: { ...ROOT_HINT },
      records: [
        r(".", "NS", "a.root-servers.net."),
        r("a.root-servers.net.", "A", "198.41.0.4"),
        r("com.", "NS", "a.gtld-servers.net."),
        r("a.gtld-servers.net.", "A", "192.5.6.30"),
      ],
    },
    {
      origin: "com.",
      server: { name: "a.gtld-servers.net.", addr: "192.5.6.30" },
      records: [
        r("com.", "NS", "a.gtld-servers.net."),
        r("example.com.", "NS", "ns1.example.com."),
        r("ns1.example.com.", "A", "192.0.2.53"),
      ],
    },
    {
      origin: "example.com.",
      server: { name: "ns1.example.com.", addr: "192.0.2.53" },
      records: [
        r("example.com.", "NS", "ns1.example.com."),
        r("ns1.example.com.", "A", "192.0.2.53"),
        r("example.com.", "A", "192.0.2.10"),
        r("example.com.", "MX", "10 mail.example.com."),
        r("mail.example.com.", "A", "192.0.2.25"),
        r("www.example.com.", "CNAME", "example.com."),
      ],
    },
  ];
}

/** Lower case with a trailing dot; "" and "." are the root. */
export function fqdn(name: string): string {
  const n = name.trim().toLowerCase();
  if (n === "" || n === ".") return ".";
  return n.endsWith(".") ? n : `${n}.`;
}

/** Is a at or below b? */
export function under(a: string, b: string): boolean {
  return b === "." || a === b || a.endsWith(`.${b}`);
}

/** The names from just below origin down to name, highest first. */
function between(name: string, origin: string): string[] {
  const out: string[] = [];
  let n = name;
  while (n !== origin && n !== ".") {
    out.unshift(n);
    const i = n.indexOf(".");
    n = i === n.length - 1 ? "." : n.slice(i + 1);
  }
  return out;
}

/** Record targets (NS and CNAME data) as names; MX keeps its preference. */
const target = (rec: Rec) => fqdn(rec.type === "MX" ? rec.data.trim().split(/\s+/).pop() ?? "" : rec.data);

export type ServerReply =
  | { kind: "refused" }
  | { kind: "referral"; cut: string; ns: number[]; glue: number[] }
  | { kind: "answer"; rcode: "NOERROR" | "NXDOMAIN"; answer: number[]; nodata: boolean };

/** Records are referred to by index within their zone. */
export function serverAnswer(zone: Zone, qname: string, qtype: RType): ServerReply {
  const recs = zone.records.map((x) => ({ ...x, name: fqdn(x.name) }));
  if (!under(qname, zone.origin)) return { kind: "refused" };
  const cutAbove = (name: string): string | null => {
    for (const n of between(name, zone.origin)) if (recs.some((x) => x.name === n && x.type === "NS")) return n;
    return null;
  };
  const cut = cutAbove(qname);
  if (cut !== null) {
    const ns = recs.map((x, i) => (x.name === cut && x.type === "NS" ? i : -1)).filter((i) => i >= 0);
    const targets = new Set(ns.map((i) => target(recs[i])));
    const glue = recs.map((x, i) => ((x.type === "A" || x.type === "AAAA") && targets.has(x.name) ? i : -1)).filter((i) => i >= 0);
    return { kind: "referral", cut, ns, glue };
  }
  const answer: number[] = [];
  const seen = new Set([qname]);
  let name = qname;
  for (;;) {
    const here = recs.map((x, i) => (x.name === name ? i : -1)).filter((i) => i >= 0);
    const exists = here.length > 0 || recs.some((x) => x.name.endsWith(`.${name}`) || (name === "." && x.name !== "."));
    if (!exists) return { kind: "answer", rcode: "NXDOMAIN", answer, nodata: false };
    const match = here.filter((i) => recs[i].type === qtype);
    if (match.length) return { kind: "answer", rcode: "NOERROR", answer: [...answer, ...match], nodata: false };
    const cname = here.find((i) => recs[i].type === "CNAME");
    // The name exists without the type: an authoritative NODATA, after any CNAMEs.
    if (cname === undefined || qtype === "CNAME") return { kind: "answer", rcode: "NOERROR", answer, nodata: true };
    answer.push(cname);
    const next = target(recs[cname]);
    if (!under(next, zone.origin) || cutAbove(next) !== null || seen.has(next)) return { kind: "answer", rcode: "NOERROR", answer, nodata: false };
    seen.add(next);
    name = next;
  }
}

export type Rcode = "NOERROR" | "NODATA" | "NXDOMAIN" | "SERVFAIL";

export interface Step {
  depth: number;
  /** The name and type asked. */
  qname: string;
  qtype: RType;
  addr: string;
  /** Index of the zone the server holds, or null if no server has this address. */
  zone: number | null;
  kind: "timeout" | "refused" | "lame" | "referral" | "answer" | "cname" | "nxdomain" | "nodata" | "loop";
  /** Records the reply used, as [zone, record] pairs. */
  used: [number, number][];
  note: string;
}

export interface Resolution {
  rcode: Rcode;
  answer: Rec[];
  steps: Step[];
  reason: string;
}

const MAX_QUERIES = 40;
const MAX_DEPTH = 3;
const MAX_CHAIN = 8;

interface Server {
  name: string;
  addr: string | null;
  /** Why no address could be had, if none. */
  noAddr?: string;
}

export function resolve(zones: Zone[], qnameIn: string, qtype: RType): Resolution {
  const steps: Step[] = [];
  let queries = 0;
  const zoneAt = (addr: string) => {
    const i = zones.findIndex((z) => z.server.addr === addr);
    return i < 0 ? null : i;
  };
  const rec = (zi: number, i: number): Rec => ({ ...zones[zi].records[i], name: fqdn(zones[zi].records[i].name) });

  const run = (qname0: string, depth: number): { rcode: Rcode; answer: Rec[]; reason: string } => {
    let qname = qname0;
    const seen = new Set([qname]);
    const chain: Rec[] = [];
    let servers: Server[] = [{ ...ROOT_HINT }];
    let cutName = ".";
    outer: for (;;) {
      let lastFail = "";
      for (const srv of servers) {
        if (queries >= MAX_QUERIES) return { rcode: "SERVFAIL", answer: chain, reason: "too many queries" };
        let addr = srv.addr;
        if (addr === null) {
          if (srv.noAddr) {
            lastFail = srv.noAddr;
            continue;
          }
          if (depth >= MAX_DEPTH) {
            lastFail = `lookups of name-server addresses nested too deep`;
            continue;
          }
          const sub = run(srv.name, depth + 1);
          const a = sub.rcode === "NOERROR" ? sub.answer.find((x) => x.type === "A" && x.name === sub.answer[sub.answer.length - 1].name) : undefined;
          if (!a) {
            lastFail = `the address of ${srv.name} could not be found (${sub.rcode})`;
            continue;
          }
          addr = a.data.trim();
        }
        queries++;
        const zi = zoneAt(addr);
        const base = { depth, qname, qtype: depth > 0 ? ("A" as RType) : qtype, addr, zone: zi };
        const askType: RType = depth > 0 ? "A" : qtype;
        if (zi === null) {
          steps.push({ ...base, kind: "timeout", used: [], note: `no server at ${addr}` });
          lastFail = `no server answers at ${addr}`;
          continue;
        }
        const reply = serverAnswer(zones[zi], qname, askType);
        if (reply.kind === "refused") {
          steps.push({ ...base, kind: "refused", used: [], note: `${zones[zi].server.name} holds only ${zones[zi].origin}` });
          lastFail = `${srv.name} is not authoritative for ${qname} (lame delegation)`;
          continue;
        }
        if (reply.kind === "referral") {
          const used: [number, number][] = [...reply.ns, ...reply.glue].map((i) => [zi, i]);
          if (!(under(reply.cut, cutName) && reply.cut !== cutName && under(qname, reply.cut))) {
            steps.push({ ...base, kind: "lame", used, note: `back to ${reply.cut}, which is not below ${cutName}` });
            lastFail = `${srv.name} refers back to ${reply.cut} instead of answering (lame delegation)`;
            continue;
          }
          const next: Server[] = reply.ns.map((i) => {
            const name = target(rec(zi, i));
            const glue = reply.glue.map((g) => rec(zi, g)).find((g) => g.name === name && g.type === "A" && under(name, cutName));
            if (glue) return { name, addr: glue.data.trim() };
            if (under(name, reply.cut)) return { name, addr: null, noAddr: `${name} lies inside ${reply.cut}, so its address must come as glue, and the referral has none` };
            return { name, addr: null };
          });
          const glueNote = next.map((s) => (s.addr ? `${s.name} at ${s.addr}` : `${s.name} (no glue)`)).join(", ");
          steps.push({ ...base, kind: "referral", used, note: `to ${reply.cut}: ${glueNote}` });
          servers = next;
          cutName = reply.cut;
          continue outer;
        }
        const used: [number, number][] = reply.answer.map((i) => [zi, i]);
        const recs = reply.answer.map((i) => rec(zi, i));
        chain.push(...recs);
        const last = recs[recs.length - 1];
        if (reply.rcode === "NXDOMAIN") {
          steps.push({ ...base, kind: "nxdomain", used, note: `${recs.length ? target(last) : qname} does not exist` });
          return { rcode: "NXDOMAIN", answer: chain, reason: `${zones[zi].origin} has no name ${recs.length ? target(last) : qname}` };
        }
        if (last && last.type === askType) {
          steps.push({ ...base, kind: "answer", used, note: recs.map((x) => `${x.type} ${x.data}`).join(", ") });
          return { rcode: "NOERROR", answer: chain, reason: "" };
        }
        if (last && last.type === "CNAME" && !reply.nodata) {
          const t = target(last);
          if (seen.has(t)) {
            steps.push({ ...base, kind: "loop", used, note: `to ${t}, already in the chain` });
            return { rcode: "SERVFAIL", answer: chain, reason: `the CNAME chain loops back to ${t}` };
          }
          if (chain.length > MAX_CHAIN) return { rcode: "SERVFAIL", answer: chain, reason: "CNAME chain too long" };
          steps.push({ ...base, kind: "cname", used, note: `to ${t}; start again at the root` });
          seen.add(t);
          qname = t;
          servers = [{ ...ROOT_HINT }];
          cutName = ".";
          continue outer;
        }
        steps.push({ ...base, kind: "nodata", used, note: `${recs.length ? target(last) : qname} exists but has no ${askType} record` });
        return { rcode: "NODATA", answer: chain, reason: `${recs.length ? target(last) : qname} has no ${askType} record` };
      }
      return { rcode: "SERVFAIL", answer: chain, reason: lastFail || "no server to ask" };
    }
  };
  const out = run(fqdn(qnameIn), 0);
  return { ...out, steps };
}

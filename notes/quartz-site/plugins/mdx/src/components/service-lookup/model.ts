// The logic of the Service lookup figure, free of the DOM: a small iptables
// rule interpreter that walks the first packet of a connection through the
// nat rules kube-proxy wrote (captured with iptables-save), counting every rule
// the kernel evaluates, and the equivalent walk through kube-proxy's nftables
// table (one verdict-map lookup, one numgen draw).
//
// Only the matches kube-proxy uses for ClusterIP traffic are interpreted:
// -s/-d with optional "!", -p/--dport, -m statistic --mode random
// --probability, and -m addrtype --dst-type LOCAL. Targets: a user chain
// (jump, then continue after it returns), RETURN, MARK (non-terminating),
// DNAT and ACCEPT (terminating in the nat table).

export interface Net {
  neg: boolean;
  addr: number; // IPv4 as an unsigned 32-bit number
  bits: number;
}

export interface Rule {
  chain: string;
  index: number; // 1-based position in its chain
  text: string; // the rule as iptables-save printed it, comments removed
  comment?: string;
  src?: Net;
  dst?: Net;
  proto?: string;
  dport?: number;
  prob?: number; // --probability as printed
  dstLocal?: boolean; // -m addrtype --dst-type LOCAL
  dstNotLoopback?: boolean; // ! -d 127.0.0.0/8 in the same rule as addrtype
  target: string;
  targetArgs: string;
}

export type Chains = Record<string, Rule[]>;

export function ip4(s: string): number {
  const p = s.split(".").map(Number);
  return (((p[0] << 24) >>> 0) + (p[1] << 16) + (p[2] << 8) + p[3]) >>> 0;
}

function net(s: string, neg: boolean): Net {
  const [a, b] = s.split("/");
  return { neg, addr: ip4(a), bits: b === undefined ? 32 : Number(b) };
}

export function inNet(n: Net, a: number): boolean {
  const mask = n.bits === 0 ? 0 : (0xffffffff << (32 - n.bits)) >>> 0;
  const hit = ((a & mask) >>> 0) === ((n.addr & mask) >>> 0);
  return n.neg ? !hit : hit;
}

/** Split an iptables-save line into tokens, keeping quoted comments together. */
function tokens(line: string): string[] {
  const out: string[] = [];
  const re = /"((?:[^"\\]|\\.)*)"|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) out.push(m[1] !== undefined ? m[1] : m[2]);
  return out;
}

/** Parse "-A CHAIN ..." lines of one table into chains of rules. */
export function parseRules(lines: string[]): Chains {
  const chains: Chains = {};
  for (const line of lines) {
    const t = tokens(line);
    if (t[0] !== "-A") continue;
    const chain = t[1];
    const r: Rule = { chain, index: 0, text: "", target: "", targetArgs: "" };
    const kept: string[] = ["-A", chain];
    let neg = false;
    for (let i = 2; i < t.length; i++) {
      const k = t[i];
      if (k === "!") { neg = true; kept.push(k); continue; }
      if (k === "-m" && t[i + 1] === "comment") { r.comment = t[i + 3]; i += 3; continue; }
      if (k === "-s") { r.src = net(t[++i], neg); kept.push(k, t[i]); neg = false; continue; }
      if (k === "-d") {
        const n = net(t[++i], neg);
        if (r.dstLocal && n.neg && n.addr === ip4("127.0.0.0")) r.dstNotLoopback = true; else r.dst = n;
        kept.push(k, t[i]); neg = false; continue;
      }
      if (k === "-p") { r.proto = t[++i]; kept.push(k, t[i]); continue; }
      if (k === "--dport") { r.dport = Number(t[++i]); kept.push(k, t[i]); continue; }
      if (k === "--probability") { r.prob = Number(t[++i]); kept.push(k, t[i]); continue; }
      if (k === "--dst-type" && t[i + 1] === "LOCAL") { r.dstLocal = true; kept.push(k, t[++i]); continue; }
      if (k === "-j") { r.target = t[++i]; kept.push(k, t[i]); r.targetArgs = t.slice(i + 1).join(" "); kept.push(...t.slice(i + 1)); break; }
      kept.push(k);
    }
    r.text = kept.join(" ");
    (chains[chain] ??= []).push(r);
    r.index = chains[chain].length;
  }
  return chains;
}

export interface Packet {
  src: string;
  dst: string;
  proto: string;
  dport: number;
}

export interface Step {
  chain: string;
  index: number;
  matched: boolean;
  draw?: number; // the 31-bit random value compared with the threshold, statistic rules only
}

export interface Walk {
  steps: Step[];
  evaluated: number; // rules evaluated across all chains
  path: string[]; // chains entered, in order
  dnat?: string; // destination after DNAT
  marked: boolean; // the masquerade mark was set
}

/** True for a MARK target that ORs bits in: "--or-mark M", which iptables-save prints as
 * "--set-xmark M/M" (clear the bits of the mask, then XOR the value). */
export function setsMark(args: string): boolean {
  if (args.includes("--or-mark")) return true;
  const m = args.match(/--set-xmark (\S+)\/(\S+)/);
  return !!m && Number(m[1]) === Number(m[2]) && Number(m[1]) !== 0;
}

/** The kernel's integer threshold for --probability p (xt_statistic compares
 * get_random_u32() & 0x7FFFFFFF with round(p * 2^31)). */
export function threshold(p: number): number {
  return Math.round(p * 0x80000000);
}

/**
 * Walk the first packet of a new connection through the nat table, starting at
 * `start`. `rand31` returns the 31-bit random value for each statistic rule
 * reached, in order. `local` lists the addresses the node owns (for addrtype).
 */
export function walk(chains: Chains, start: string, pkt: Packet, rand31: () => number, local: string[] = []): Walk {
  const steps: Step[] = [];
  const path: string[] = [];
  const res: Walk = { steps, evaluated: 0, path, marked: false };
  const src = ip4(pkt.src), dst = ip4(pkt.dst);
  const loc = new Set(local.map(ip4));
  let done = false;
  const run = (name: string, depth: number) => {
    if (depth > 16) throw new Error("jump depth");
    path.push(name);
    for (const r of chains[name] ?? []) {
      let ok = true;
      if (r.src && !inNet(r.src, src)) ok = false;
      if (ok && r.dst && !inNet(r.dst, dst)) ok = false;
      if (ok && r.proto && r.proto !== pkt.proto) ok = false;
      if (ok && r.dport !== undefined && r.dport !== pkt.dport) ok = false;
      if (ok && r.dstLocal && !loc.has(dst)) ok = false;
      if (ok && r.dstNotLoopback && dst >>> 24 === 127) ok = false;
      const step: Step = { chain: name, index: r.index, matched: false };
      if (ok && r.prob !== undefined) {
        step.draw = rand31() & 0x7fffffff;
        ok = step.draw < threshold(r.prob);
      }
      step.matched = ok;
      steps.push(step);
      res.evaluated++;
      if (!ok) continue;
      if (r.target === "DNAT") {
        res.dnat = r.targetArgs.replace("--to-destination ", "");
        done = true;
        return;
      }
      if (r.target === "ACCEPT") { done = true; return; }
      if (r.target === "RETURN") return;
      if (r.target === "MARK") { if (setsMark(r.targetArgs)) res.marked = true; continue; }
      if (chains[r.target]) {
        run(r.target, depth + 1);
        if (done) return;
        continue;
      }
    }
  };
  run(start, 0);
  return res;
}

/** Probability that rule k (1-based) of an n-rule cascade is reached and that it is chosen,
 * using the quantized thresholds the kernel compares against. */
export function cascade(probs: number[]): { reach: number[]; chosen: number[]; expectedEvaluated: number } {
  const reach: number[] = [], chosen: number[] = [];
  let r = 1;
  for (let k = 0; k < probs.length; k++) {
    const p = k === probs.length - 1 ? 1 : threshold(probs[k]) / 0x80000000;
    reach.push(r);
    chosen.push(r * p);
    r *= 1 - p;
  }
  return { reach, chosen, expectedEvaluated: reach.reduce((a, b) => a + b, 0) };
}

/** kube-proxy's nftables table, reduced to what a ClusterIP packet touches. */
export interface NftData {
  outputChain: string[]; // rules of nat-output
  servicesChain: string[]; // rules of the services chain
  serviceIps: Record<string, string>; // "ip . tcp . port" -> chain name
  serviceChains: Record<string, string[]>; // chain -> rules
}

export interface NftWalk {
  steps: { chain: string; rule: string; note: string }[];
  evaluated: number; // rules evaluated
  lookups: number; // set and map lookups
  dnat?: string;
}

/** Walk the same packet through the nftables ruleset: jump services, the masquerade
 * check (a set lookup), the service-ips verdict map, then the service chain's
 * numgen draw (or a plain dnat for a single endpoint). `rand` is in [0, 1). */
export function walkNft(d: NftData, pkt: Packet, rand: () => number, clusterCidr = "10.244.0.0/16"): NftWalk {
  const steps: NftWalk["steps"] = [];
  const res: NftWalk = { steps, evaluated: 0, lookups: 0 };
  steps.push({ chain: "nat-output", rule: d.outputChain[0], note: "" });
  res.evaluated++;
  const key = `${pkt.dst} . ${pkt.proto} . ${pkt.dport}`;
  const target = d.serviceIps[key];
  const isCluster = Object.keys(d.serviceIps).some((k) => k.startsWith(pkt.dst + " "));
  const fromPods = inNet(net(clusterCidr, false), ip4(pkt.src));
  steps.push({ chain: "services", rule: d.servicesChain[0], note: isCluster && !fromPods ? "mark for masquerade" : "no match" });
  res.evaluated++; res.lookups++;
  steps.push({ chain: "services", rule: d.servicesChain[1], note: target ? `map hit: goto ${target}` : "map miss" });
  res.evaluated++; res.lookups++;
  if (!target) return res;
  const rule = d.serviceChains[target][0];
  res.evaluated++;
  const m = rule.match(/numgen random mod (\d+) map \{ (.*) \}/);
  if (m) {
    const n = Number(m[1]);
    const i = Math.floor(rand() * n);
    const dests = m[2].split(", ").map((e) => e.split(" : ")[1].replace(" . ", ":"));
    res.dnat = dests[i];
    res.lookups++;
    steps.push({ chain: target, rule, note: `numgen = ${i}: dnat to ${res.dnat}` });
  } else {
    const one = rule.match(/dnat to (\S+)/);
    res.dnat = one ? one[1] : undefined;
    steps.push({ chain: target, rule, note: "single endpoint" });
  }
  return res;
}

/** The 31-bit draws a seeded generator gives, for statistic rules. */
export function rand31From(next: () => number): () => number {
  return () => Math.floor(next() * 0x100000000) & 0x7fffffff;
}

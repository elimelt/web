#!/usr/bin/env python3
"""figure_data.py: build the ServiceLookup figure's data module and its test fixture.

  python3 figure_data.py TRACEDIR RESULTSDIR DATA_TS FIXTURE_JSON

TRACEDIR holds demo-iptables-nat.txt, demo-nft.txt and trace-*.txt from trace.sh;
RESULTSDIR holds results.jsonl and dist.jsonl from bench.py. The fixture also carries
reference walks computed here by an independent interpreter (a different code path from
the figure's TypeScript model), which the figure's test compares against.
"""
import json, re, shlex, statistics, sys

CLIENT = "10.250.255.1"  # source address of connections made inside the namespace
LOCAL = ["127.0.0.1", "10.250.255.1"] + [f"10.250.1.{i}" for i in range(1, 9)] + [f"10.250.2.{i}" for i in range(1, 6)]


def nat_lines(path):
    """The kube-proxy part of the nat table: OUTPUT, KUBE-* chains (counters and headers dropped)."""
    keep = []
    for l in open(path):
        l = l.rstrip("\n")
        if l.startswith("-A "):
            keep.append(l)
    return keep


def nft_data(path):
    text = open(path).read()
    chains, cur = {}, None
    for l in text.splitlines():
        s = l.strip()
        m = re.match(r"chain (\S+) \{", s)
        if m:
            cur = m.group(1); chains[cur] = []; continue
        if s == "}":
            cur = None; continue
        if cur and s and not s.startswith(("type ", "comment ")):
            chains[cur].append(s)
    m = re.search(r"map service-ips \{.*?elements = \{(.*?)\}\s*\n\s*\}", text, re.S)
    elems = {}
    for e in re.split(r",\s*", " ".join(m.group(1).split())):
        if " : goto " in e:
            k, v = e.split(" : goto ")
            elems[k.strip()] = v.strip()
    used = set(elems.values())
    return {"outputChain": chains["nat-output"], "servicesChain": chains["services"],
            "serviceIps": elems, "serviceChains": {c: chains[c] for c in used}}


# ---- an independent reference interpreter for the iptables walk ----------------------------
def to_int(a):
    return int.from_bytes(bytes(map(int, a.split("."))), "big")


def in_net(spec, addr):
    a, _, bits = spec.partition("/")
    bits = int(bits or 32)
    mask = (0xFFFFFFFF << (32 - bits)) & 0xFFFFFFFF if bits else 0
    return (to_int(addr) & mask) == (to_int(a) & mask)


def ref_walk(lines, pkt, outcomes):
    """Walk like the kernel, with statistic outcomes given as a list of booleans."""
    chains = {}
    for l in lines:
        t = shlex.split(l)
        chains.setdefault(t[1], []).append(t)
    outs = list(outcomes)
    trace, path, state = [], [], {"dnat": None, "done": False, "marked": False}

    def matches(t):
        i, neg = 2, False
        while i < len(t):
            k = t[i]
            if k == "!":
                neg = True; i += 1; continue
            if k == "-s":
                if in_net(t[i + 1], pkt["src"]) == neg: return False
                neg = False; i += 2; continue
            if k == "-d":
                if in_net(t[i + 1], pkt["dst"]) == neg: return False
                neg = False; i += 2; continue
            if k == "-p":
                if t[i + 1] != pkt["proto"]: return False
                i += 2; continue
            if k == "--dport":
                if int(t[i + 1]) != pkt["dport"]: return False
                i += 2; continue
            if k == "--dst-type":
                if pkt["dst"] not in LOCAL: return False
                i += 2; continue
            if k == "--probability":
                return outs.pop(0)
            if k == "-j":
                return True
            i += 1
        return True

    def run(name):
        path.append(name)
        for idx, t in enumerate(chains.get(name, []), 1):
            ok = matches(t)
            trace.append([name, idx, ok])
            if not ok:
                continue
            j = t.index("-j"); tgt = t[j + 1]
            if tgt == "DNAT":
                state["dnat"] = t[j + 3]; state["done"] = True; return
            if tgt == "MARK":
                # --or-mark M is saved as --set-xmark M/M
                xm = t[t.index("--set-xmark") + 1].split("/") if "--set-xmark" in t else None
                ors = "--or-mark" in t or (xm is not None and int(xm[0], 16) == int(xm[1], 16) != 0)
                state["marked"] = state["marked"] or ors; continue
            if tgt == "RETURN":
                return
            if tgt in chains:
                run(tgt)
                if state["done"]: return

    run("OUTPUT")
    return {"trace": trace, "path": path, "dnat": state["dnat"], "marked": state["marked"], "evaluated": len(trace)}


def kernel_trace(path):
    """Chains and verdicts from "nft monitor trace": [table, chain, verdict] in order."""
    out = []
    for l in open(path):
        m = re.match(r"trace id \S+ ip (\S+) (\S+) (?:rule .*\(verdict (\S+)(?: (\S+))?\)|verdict (\S+)|policy (\S+))", l.strip())
        if m:
            table, chain = m.group(1), m.group(2)
            v = m.group(3) and (m.group(3) + (" " + m.group(4) if m.group(4) else "")) or m.group(5) or ("policy " + m.group(6))
            out.append([table, chain, v])
    return out


def summarize(results):
    rows = [json.loads(l) for l in open(results)]
    out = {}
    for mode in ("iptables", "nftables"):
        out[mode] = {}
        for n in sorted({r["N"] for r in rows}):
            rs = [r for r in rows if r["mode"] == mode and r["N"] == n]
            if not rs:
                continue
            def spread(vals):
                return [round(statistics.median(vals), 2), round(min(vals), 2), round(max(vals), 2)]
            out[mode][n] = {
                "runs": len(rs),
                "sync_ms": spread([r["first_sync_ms"] for r in rs]),
                "partial_ms": spread([p["ms"] for r in rs for p in r["partial_syncs"]]),
                "rules": rs[0].get("nat_rules", rs[0].get("nft_rules")),
                "first_us": spread([r["lat_first"]["p50"] for r in rs]),
                "last_us": spread([r["lat_last"]["p50"] for r in rs]),
                "direct_us": spread([r["lat_direct"]["p50"] for r in rs]),
            }
    return out


def main():
    tdir, rdir, data_ts, fixture = sys.argv[1:5]
    lines = nat_lines(f"{tdir}/demo-iptables-nat.txt")
    nft = nft_data(f"{tdir}/demo-nft.txt")
    services = []
    for l in lines:
        m = re.match(r'-A KUBE-SERVICES -d (\S+)/32 -p (\w+) -m comment --comment "([^"]+) cluster IP" -m \w+ --dport (\d+) -j (\S+)', l)
        if m:
            services.append({"name": m.group(3), "ip": m.group(1), "proto": m.group(2), "port": int(m.group(4)), "chain": m.group(5)})
    dist = next(s for s in services if s["name"] == "dist/dist")
    svc_rules = [l for l in lines if l.startswith(f"-A {dist['chain']} ") and "--probability" in l or
                 (l.startswith(f"-A {dist['chain']} ") and "KUBE-SEP" in l)]
    probs = [float(re.search(r"--probability (\S+)", l).group(1)) if "--probability" in l else 1.0 for l in svc_rules]
    endpoints = [re.search(r"-> ([0-9.:]+)", l).group(1) for l in svc_rules]
    dist_rows = [json.loads(l) for l in open(f"{rdir}/dist.jsonl")]
    measured = {}
    for mode in ("iptables", "nftables"):
        tot = {}
        for r in dist_rows:
            if r["mode"] == mode:
                for ip, c in r["counts"].items():
                    tot[ip] = tot.get(ip, 0) + c
        measured[mode] = [tot.get(e.split(":")[0], 0) for e in endpoints]
    hold = [r["hold"] for r in dist_rows if r["mode"] == "iptables"]
    data = {"lines": lines, "local": LOCAL, "client": CLIENT, "services": services,
            "nft": nft, "dist": {"service": dist, "probs": probs, "endpoints": endpoints, "measured": measured,
                                  "connsPerRun": dist_rows[0]["conns"], "runs": len(dist_rows) // 2, "hold": hold},
            "scale": summarize(f"{rdir}/results.jsonl")}
    with open(data_ts, "w") as f:
        f.write("// Generated by content/systems/kubernetes/networking-experiments/figure_data.py from the rules\n"
                "// kube-proxy v1.38.0 wrote in a private network namespace (iptables-save, nft list table) and\n"
                "// from results.jsonl and dist.jsonl (measurements on Linux 6.18). Do not edit by hand.\n\n")
        f.write("import type { NftData } from \"./model\";\n\n")
        f.write("export const DATA: {\n  lines: string[]; local: string[]; client: string;\n"
                "  services: { name: string; ip: string; proto: string; port: number; chain: string }[];\n"
                "  nft: NftData;\n  dist: { service: { name: string; ip: string; proto: string; port: number; chain: string }; probs: number[]; endpoints: string[];\n"
                "    measured: Record<string, number[]>; connsPerRun: number; runs: number; hold: { round_trips: number; svc_rule_packets_delta: number[]; conntrack_entries_delta: number }[] };\n"
                "  scale: Record<string, Record<string, { runs: number; sync_ms: number[]; partial_ms: number[]; rules: number; first_us: number[]; last_us: number[]; direct_us: number[] }>>;\n} = ")
        f.write(json.dumps(data, indent=None, separators=(",", ":")))
        f.write(";\n")
    # reference walks: every service, with every statistic outcome pattern that reaches each endpoint
    walks = []
    for s in services:
        pkt = {"src": CLIENT, "dst": s["ip"], "proto": s["proto"], "dport": s["port"]}
        n = sum(1 for l in lines if l.startswith(f"-A {s['chain']} ") and "-j KUBE-SEP" in l)
        for k in range(n):
            outcomes = [False] * k + ([True] if k < n - 1 else [])
            w = ref_walk(lines, pkt, outcomes)
            walks.append({"service": s["name"], "pkt": pkt, "outcomes": outcomes, **w})
    miss = {"src": CLIENT, "dst": "10.96.255.254", "proto": "tcp", "dport": 80}
    walks.append({"service": None, "pkt": miss, "outcomes": [], **ref_walk(lines, miss, [])})
    traces = {}
    for mode in ("iptables", "nftables"):
        for k in (1, 2, 3):
            try:
                ep = open(f"{tdir}/trace-{mode}-{k}.endpoint.txt").read().split()[0]
                traces[f"{mode}-{k}"] = {"endpoint": ep, "events": kernel_trace(f"{tdir}/trace-{mode}-{k}.txt")}
            except (FileNotFoundError, IndexError):
                pass
    json.dump({"walks": walks, "kernelTraces": traces, "distIP": dist["ip"]}, open(fixture, "w"), indent=1)


if __name__ == "__main__":
    main()

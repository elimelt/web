#!/usr/bin/env python3
"""bench.py OUTDIR N[,N...] RUNS: kube-proxy v1.38.0 sync time, rule counts and new-connection latency.

For each N (cumulative: Services s00001..sN, 4 endpoints each, plus "dist" and "kubernetes"),
for each run, for mode in iptables then nftables:
  fresh network namespace (netns.sh), echo server on :8080, then under flock /tmp/k8s-bench.lock:
  start kube-proxy, wait for its first full sync and read "SyncProxyRules complete" elapsed,
  count rules, time 2000 new connections each to the first and last Service in KUBE-SERVICES
  order (taken from this run's iptables dump) and directly to an endpoint, interleaved in 20 rounds, then change one
  Service's EndpointSlice three times and read the three partial-sync times.
One JSON line per measurement goes to OUTDIR/results.jsonl; logs and dumps go to OUTDIR/raw/.
Run as root from any directory: python3 -I bench.py OUTDIR 100,1000,5000,10000 3 [EXISTING [MODES]]
                                 python3 -I bench.py OUTDIR dist 3   (endpoint distribution, see dist())
"""
import fcntl, json, os, re, subprocess as sp, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
KP = "/opt/k8s/bin/kube-proxy"
CONNLAT = os.environ.get("CONNLAT", "/home/claude/scratch/networking/bin/connlat")
NS = "kpbench"
CONNS = 2000


def sh(cmd, **kw):
    return sp.run(cmd, shell=True, check=True, capture_output=True, text=True, **kw).stdout


def nsx(cmd):
    return sh(f"ip netns exec {NS} {cmd}")


def kp_cmd(mode):
    return (f"ip netns exec {NS} {KP} --kubeconfig /opt/k8s/cluster/cp5.kubeconfig --proxy-mode {mode} "
            "--hostname-override kpnode --cluster-cidr 10.244.0.0/16 --conntrack-max-per-core 0 "
            "--conntrack-tcp-timeout-established 0 --conntrack-tcp-timeout-close-wait 0 --oom-score-adj 0 "
            "--metrics-bind-address 127.0.0.1:10249 --healthz-bind-address 127.0.0.1:10256 -v 2")


def go_duration_ms(d):
    """Parse a Go time.Duration string such as 1m15.13s, 784.1ms or 950µs into milliseconds."""
    unit = {"h": 3.6e6, "m": 6e4, "s": 1e3, "ms": 1.0, "µs": 1e-3, "us": 1e-3, "ns": 1e-6}
    parts = re.findall(r"([0-9.]+)(h|ms|m|s|µs|us|ns)", d)
    assert parts and "".join(a + b for a, b in parts) == d, d
    return sum(float(a) * unit[b] for a, b in parts)


def syncs(log):
    """(fullSync, elapsed_ms) for every completed sync, in order."""
    out, full = [], None
    for line in open(log):
        m = re.search(r'"Syncing (?:iptables|nftables) rules".*fullSync=(\w+)', line)
        if m:
            full = m.group(1) == "true"
        m = re.search(r'"SyncProxyRules complete".*elapsed="([^"]+)"', line)
        if m:
            out.append((full, go_duration_ms(m.group(1))))
    return out


def wait_syncs(log, n, timeout=1800):
    t = time.time()
    while time.time() - t < timeout:
        s = syncs(log)
        if len(s) >= n:
            return s
        time.sleep(0.2)
    raise RuntimeError(f"timed out waiting for sync {n} in {log}")


def lat(ip, port):
    out = nsx(f"{CONNLAT} lat {ip} {port} {CONNS}").split()
    return dict(zip(out[0::2], map(float, out[1::2])))


def multi(targets):
    """Interleaved connect() timing: first and last Service in KUBE-SERVICES order, and an endpoint
    directly (no Service), 20 rounds of 100 connections to each in turn."""
    order = [("lat_first", f"{targets['first']}:80"), ("lat_last", f"{targets['last']}:80"), ("lat_direct", "10.250.1.1:8080")]
    out = nsx(f"{CONNLAT} multi {CONNS} 20 " + " ".join(t for _, t in order))
    res = {}
    for (key, _), line in zip(order, out.splitlines()):
        f = line.split()[1:]
        res[key] = dict(zip(f[0::2], map(float, f[1::2])))
    return res


def counts(mode):
    if mode == "iptables":
        nat = nsx("iptables-save -t nat")
        return {"nat_rules": sum(l.startswith("-A") for l in nat.splitlines()),
                "nat_chains": sum(l.startswith(":") for l in nat.splitlines())}, nat
    js = json.loads(nsx("nft -j list table ip kube-proxy"))["nftables"]
    rules = sum("rule" in o for o in js)
    chains = sum("chain" in o for o in js)
    elems = {o["map"]["name"]: len(o["map"].get("elem", [])) for o in js if "map" in o}
    return {"nft_rules": rules, "nft_chains": chains, "service_ips_elems": elems.get("service-ips", 0)}, None


def order(nat):
    """ClusterIPs in KUBE-SERVICES order, for the bench Services only."""
    ips = []
    for l in nat.splitlines():
        m = re.match(r'-A KUBE-SERVICES -d (\S+)/32 .*--comment "bench/s\d+ cluster IP"', l)
        if m:
            ips.append(m.group(1))
    return ips


def one(out, n, run, mode, targets):
    raw = f"{out}/raw"
    sh(f"{HERE}/netns.sh down {NS}; {HERE}/netns.sh up {NS} 6448")
    # "ip netns exec" execs its command, so these Popen pids are the server and kube-proxy themselves
    srv = sp.Popen(["ip", "netns", "exec", NS, "python3", "-I", f"{HERE}/server.py", "8080"],
                   stdout=sp.DEVNULL, stderr=sp.DEVNULL)
    time.sleep(0.5)
    log = f"{raw}/kp-{mode}-N{n}-r{run}.txt"
    if True:  # the caller holds /tmp/k8s-bench.lock
        t0 = time.time()
        kp = sp.Popen(kp_cmd(mode).split(), stdout=open(log, "w"), stderr=sp.STDOUT)
        first = wait_syncs(log, 1)
        ready_s = time.time() - t0
        time.sleep(3)  # let any follow-up sync finish
        c, nat = counts(mode)
        if mode == "iptables":
            ips = order(nat)
            targets["first"], targets["last"], targets["pos"] = ips[0], ips[-1], len(ips)
            if n == 100 and run == 1:
                open(f"{raw}/iptables-nat-N100.txt", "w").write(nat)
        elif n == 100 and run == 1:
            open(f"{raw}/nft-N100.txt", "w").write(nsx("nft list table ip kube-proxy"))
        if "first" not in targets:  # nftables-only run: no KUBE-SERVICES order, use s00001 and sN
            ip = lambda name: json.loads(sh(f"python3 -I {HERE}/objects.py get bench {name}"))["spec"]["clusterIP"]
            targets["first"], targets["last"], targets["pos"] = ip("s00001"), ip(f"s{n:05d}"), None
        res = {"mode": mode, "N": n, "run": run, "first_sync_ms": first[0][1], "first_sync_full": first[0][0],
               "start_to_first_sync_s": round(ready_s, 2), **c,
               **multi(targets), "kube_services_len": targets["pos"]}
        before = len(syncs(log))
        partial = []
        for i, k in enumerate((5, 4, 5)):
            sh(f"python3 -I {HERE}/objects.py bump 1 {k}")
            s = wait_syncs(log, before + i + 1, timeout=60)
            partial.append(s[before + i])
        res["partial_syncs"] = [{"full": f, "ms": ms} for f, ms in partial]
        sh(f"python3 -I {HERE}/objects.py bump 1 4")  # restore 4 endpoints for the next run
        kp.terminate(); kp.wait()
    srv.terminate(); srv.wait()
    with open(f"{out}/results.jsonl", "a") as f:
        f.write(json.dumps(res) + "\n")
    print(json.dumps({k: res[k] for k in ("mode", "N", "run", "first_sync_ms")}),
          res["lat_first"]["p50"], res["lat_last"]["p50"], res["lat_direct"]["p50"], res["partial_syncs"], flush=True)


def dist(out, runs, conns=20000):
    """Endpoint choice for Service dist/dist (5 endpoints): COUNT connections per run and mode,
    and, in iptables mode, the NAT rule counters and conntrack entries for one long connection."""
    raw = f"{out}/raw"
    dip = json.loads(sh("python3 -I " + HERE + "/objects.py get dist dist"))["spec"]["clusterIP"]
    with open("/tmp/k8s-bench.lock", "w") as lk:
        fcntl.flock(lk, fcntl.LOCK_EX)
        for run in range(1, runs + 1):
            for mode in ("iptables", "nftables"):
                sh(f"{HERE}/netns.sh down {NS}; {HERE}/netns.sh up {NS} 6448")
                srv = sp.Popen(["ip", "netns", "exec", NS, "python3", "-I", f"{HERE}/server.py", "8080"],
                               stdout=sp.DEVNULL, stderr=sp.DEVNULL)
                log = f"{raw}/kp-dist-{mode}-r{run}.txt"
                kp = sp.Popen(kp_cmd(mode).split(), stdout=open(log, "w"), stderr=sp.STDOUT)
                wait_syncs(log, 1)
                time.sleep(3)
                res = {"mode": mode, "run": run, "conns": conns, "clusterIP": dip}
                if mode == "iptables":
                    nat = nsx("iptables-save -t nat")
                    svc = re.search(r'-A KUBE-SERVICES -d ' + re.escape(dip) + r'/32 .* -j (KUBE-SVC-\S+)', nat).group(1)
                    res["svc_chain"] = [l for l in nat.splitlines() if l.startswith(f"-A {svc} ")]
                    open(f"{raw}/dist-iptables-r{run}.txt", "w").write(nat)

                    def ctr():
                        z = nsx(f"iptables -t nat -L {svc} -n -v -x")
                        return [int(l.split()[0]) for l in z.splitlines()[2:] if l.strip()]

                    def ct():
                        return int(nsx(f"conntrack -L -d {dip} 2>/dev/null | wc -l").strip())
                    c0, t0 = ctr(), ct()
                    nsx(f"{CONNLAT} hold {dip} 80 1000")
                    c1, t1 = ctr(), ct()
                    res["hold"] = {"round_trips": 1000, "svc_rule_packets_delta": [b - a for a, b in zip(c0, c1)],
                                   "conntrack_entries_delta": t1 - t0}
                else:
                    open(f"{raw}/dist-nft-r{run}.txt", "w").write(nsx("nft list table ip kube-proxy"))
                cnt = {}
                for line in nsx(f"{CONNLAT} dist {dip} 80 {conns}").splitlines():
                    ip_, c = line.split()
                    cnt[ip_] = int(c)
                res["counts"] = dict(sorted(cnt.items()))
                kp.terminate(); kp.wait(); srv.terminate(); srv.wait()
                with open(f"{out}/dist.jsonl", "a") as f:
                    f.write(json.dumps(res) + "\n")
                print(mode, run, res["counts"], res.get("hold"), flush=True)
    sh(f"{HERE}/netns.sh down {NS}")


def main():
    if sys.argv[2] == "dist":
        os.makedirs(f"{sys.argv[1]}/raw", exist_ok=True)
        return dist(sys.argv[1], int(sys.argv[3]))
    out, ns_, runs = sys.argv[1], [int(x) for x in sys.argv[2].split(",")], int(sys.argv[3])
    os.makedirs(f"{out}/raw", exist_ok=True)
    have = int(sys.argv[4]) if len(sys.argv) > 4 else 0  # Services s00001..s<have> that already exist
    modes = sys.argv[5].split(",") if len(sys.argv) > 5 else ["iptables", "nftables"]
    if have > ns_[0]:
        sh(f"python3 -I {HERE}/objects.py delete {ns_[0] + 1} {have}")
        have = ns_[0]
    for n in ns_:
        if n > have:
            sh(f"python3 -I {HERE}/objects.py create {have + 1} {n} 4")
            have = n
            time.sleep(2)
        # one lock hold per N (every run, both modes) while that takes a few minutes; for large N,
        # where one iptables full sync takes minutes, one hold per run
        groups = [list(range(1, runs + 1))] if n < 5000 else [[r] for r in range(1, runs + 1)]
        for group in groups:
            with open("/tmp/k8s-bench.lock", "w") as lk:
                fcntl.flock(lk, fcntl.LOCK_EX)
                for run in group:
                    targets = {}
                    for mode in modes:
                        one(out, n, run, mode, targets)
    sh(f"{HERE}/netns.sh down {NS}")


if __name__ == "__main__":
    main()

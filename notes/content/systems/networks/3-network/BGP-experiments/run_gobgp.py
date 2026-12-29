"""Announce and withdraw one prefix across a network of real GoBGP speakers.

Each AS is one gobgpd process. AS i listens for BGP on 127.0.87.i and serves
its gRPC API on 127.0.88.i, both on one port, so the run needs no root and no
other port. Every daemon logs at debug level; a reader thread time-stamps each
"sent update" and "received update" line as it arrives on the pipe.

For each run: start the daemons, wait for every session to reach Established,
announce the prefix at the origin, wait until no UPDATE has been seen for
QUIET seconds, read every AS's best path, withdraw the prefix, wait again and
check that every Loc-RIB is empty.

    python3 run_gobgp.py --gobgpd PATH --gobgp PATH --topo gao --policy gr \
        --runs 10 --out results/gao-gr.json
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from topologies import GAO, ORIGIN_PREFIX, clique, neighbors, relationship  # noqa: E402

PORT = 8705
QUIET = 2.0
ASN_BASE = 64500
LOCAL_PREF = {"customer": 200, "peer": 150, "provider": 100}
TAG = {"customer": "65000:1", "peer": "65000:2", "provider": "65000:3"}


def bgp_addr(i):
    return f"127.0.87.{i}"


def api_addr(i):
    return f"127.0.88.{i}"


# Keep the client off any configured proxy: every daemon is on this machine.
LOCAL = {**os.environ, "no_proxy": ",".join(api_addr(i) for i in range(1, 9)), "NO_PROXY": ",".join(api_addr(i) for i in range(1, 9))}


def config(topo, me, policy):
    lines = [
        "[global.config]",
        f"  as = {ASN_BASE + me}",
        f'  router-id = "{bgp_addr(me)}"',
        f"  port = {PORT}",
        f'  local-address-list = ["{bgp_addr(me)}"]',
    ]
    nbrs = neighbors(topo, me)
    for n in nbrs:
        lines += [
            "[[neighbors]]",
            "  [neighbors.config]",
            f'    neighbor-address = "{bgp_addr(n)}"',
            f"    peer-as = {ASN_BASE + n}",
            "  [neighbors.transport.config]",
            f'    local-address = "{bgp_addr(me)}"',
            f"    remote-port = {PORT}",
            "  [neighbors.timers.config]",
            "    connect-retry = 1",
            "    hold-time = 30",
            "    keepalive-interval = 10",
        ]
    if policy == "gr":
        groups = {k: [bgp_addr(n) for n in nbrs if relationship(topo, me, n) == k] for k in LOCAL_PREF}
        noncust = groups["peer"] + groups["provider"]
        for k, addrs in groups.items():
            if addrs:  # an empty neighbor-set matches every neighbor in GoBGP
                lines += ["[[defined-sets.neighbor-sets]]", f'  neighbor-set-name = "{k}"',
                          "  neighbor-info-list = [" + ", ".join(f'"{a}"' for a in addrs) + "]"]
        if noncust:
            lines += ["[[defined-sets.neighbor-sets]]", '  neighbor-set-name = "noncustomer"',
                      "  neighbor-info-list = [" + ", ".join(f'"{a}"' for a in noncust) + "]"]
        lines += ["[[defined-sets.bgp-defined-sets.community-sets]]", '  community-set-name = "learned-from-peer-or-provider"',
                  f'  community-list = ["{TAG["peer"]}", "{TAG["provider"]}"]']
        # Import: tag each route with the relationship it came over and set
        # LOCAL_PREF from it (customer > peer > provider).
        lines += ["[[policy-definitions]]", '  name = "import"']
        for k, addrs in groups.items():
            if not addrs:
                continue
            lines += [
                "  [[policy-definitions.statements]]",
                f'    name = "from-{k}"',
                "    [policy-definitions.statements.conditions.match-neighbor-set]",
                f'      neighbor-set = "{k}"',
                "    [policy-definitions.statements.actions]",
                '      route-disposition = "accept-route"',
                "    [policy-definitions.statements.actions.bgp-actions]",
                f"      set-local-pref = {LOCAL_PREF[k]}",
                "    [policy-definitions.statements.actions.bgp-actions.set-community]",
                '      options = "replace"',
                "      [policy-definitions.statements.actions.bgp-actions.set-community.set-community-method]",
                f'        communities-list = ["{TAG[k]}"]',
            ]
        # Export: a route learned from a peer or provider goes to customers only.
        lines += ["[[policy-definitions]]", '  name = "export"']
        if noncust:
            lines += [
                "  [[policy-definitions.statements]]",
                '    name = "valley-free"',
                "    [policy-definitions.statements.conditions.match-neighbor-set]",
                '      neighbor-set = "noncustomer"',
                "    [policy-definitions.statements.conditions.bgp-conditions.match-community-set]",
                '      community-set = "learned-from-peer-or-provider"',
                '      match-set-options = "any"',
                "    [policy-definitions.statements.actions]",
                '      route-disposition = "reject-route"',
            ]
        lines += [
            "[global.apply-policy.config]",
            '  import-policy-list = ["import"]',
            '  default-import-policy = "accept-route"',
            '  export-policy-list = ["export"]',
            '  default-export-policy = "accept-route"',
        ]
    return "\n".join(lines) + "\n"


class Log:
    def __init__(self):
        self.lock = threading.Lock()
        self.events = []  # (t, node, kind, key, withdraw?, as_path)

    def reader(self, node, stream):
        for raw in stream:
            t = time.monotonic()
            try:
                rec = json.loads(raw)
            except ValueError:
                continue
            msg = rec.get("msg")
            if msg in ("sent update", "received update"):
                kind = "sent" if msg == "sent update" else "recv"
                attrs = rec.get("attributes") or []
                withdraw = bool(rec.get("withdrawals")) and not rec.get("nlri")
                with self.lock:
                    self.events.append((t, node, kind, rec.get("Key"), withdraw, json.dumps(attrs)[:200]))
            elif msg == "Peer Up":
                with self.lock:
                    self.events.append((t, node, "up", rec.get("Key"), False, ""))

    def since(self, t0):
        with self.lock:
            return [e for e in self.events if e[0] >= t0]

    def wait_quiet(self, t0, quiet=QUIET, limit=120.0):
        start = time.monotonic()
        while time.monotonic() - start < limit:
            time.sleep(0.1)
            ev = [e for e in self.since(t0) if e[2] in ("sent", "recv")]
            last = ev[-1][0] if ev else t0
            if ev and time.monotonic() - last >= quiet:
                return
        raise RuntimeError("no quiescence")


def cli(gobgp, node, *args):
    out = subprocess.run([gobgp, "-u", api_addr(node), "-p", str(PORT), *args], capture_output=True, text=True, timeout=20, env=LOCAL)
    if out.returncode != 0:
        raise RuntimeError(out.stderr)
    return out.stdout


def best_paths(gobgp, topo):
    best = {}
    for n in topo["nodes"]:
        rib = json.loads(cli(gobgp, n, "global", "rib", "-a", "ipv4", "-j") or "{}")
        dests = rib.get(ORIGIN_PREFIX, [])
        chosen = [d for d in dests if d.get("best")]
        if not chosen:
            best[n] = None
            continue
        path = []
        for a in chosen[0].get("attrs", []):
            if a.get("type") == 2:  # AS_PATH
                for seg in a.get("as_paths", []):
                    path += [x - ASN_BASE for x in seg.get("asns", [])]
        best[n] = path
    return best


def summarize(events, t_cmd):
    sent = [e for e in events if e[2] == "sent"]
    recv = [e for e in events if e[2] == "recv"]
    if not sent:
        return None
    first = sent[0][0]
    return {
        "updates": len(sent),
        "withdrawals": sum(1 for e in sent if e[4]),
        "received": len(recv),
        "converge_ms": round(1000 * (max(e[0] for e in recv) - first), 2) if recv else 0.0,
        "cli_to_first_ms": round(1000 * (first - t_cmd), 2),
    }


def one_run(args, topo, run_id):
    work = tempfile.mkdtemp(prefix="r10-bgp-run-", dir=args.scratch)
    log = Log()
    procs = []
    try:
        for n in topo["nodes"]:
            cfg = os.path.join(work, f"as{n}.toml")
            with open(cfg, "w") as f:
                f.write(config(topo, n, args.policy))
            p = subprocess.Popen(
                [args.gobgpd, "-f", cfg, "-l", "debug", "--pprof-disable", "--api-hosts", f"{api_addr(n)}:{PORT}"],
                stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1,
            )
            procs.append(p)
            threading.Thread(target=log.reader, args=(n, p.stdout), daemon=True).start()
        want = 2 * len(topo["edges"])
        deadline = time.monotonic() + 60
        while sum(1 for e in log.since(0) if e[2] == "up") < want:
            if time.monotonic() > deadline:
                raise RuntimeError("sessions did not come up")
            time.sleep(0.1)
        time.sleep(1.0)
        o = topo["origin"]
        t_up = time.monotonic()
        cli(args.gobgp, o, "global", "rib", "add", "-a", "ipv4", ORIGIN_PREFIX)
        log.wait_quiet(t_up)
        up = summarize(log.since(t_up), t_up)
        best = best_paths(args.gobgp, topo)
        time.sleep(0.5)
        t_down = time.monotonic()
        cli(args.gobgp, o, "global", "rib", "del", "-a", "ipv4", ORIGIN_PREFIX)
        log.wait_quiet(t_down)
        down = summarize(log.since(t_down), t_down)
        after = best_paths(args.gobgp, topo)
        return {"run": run_id, "up": up, "down": down, "best_after_up": {str(k): v for k, v in best.items()},
                "empty_after_down": all(v is None for v in after.values()), "best_after_down": {str(k): v for k, v in after.items()}}
    finally:
        for p in procs:
            p.terminate()
        for p in procs:
            try:
                p.wait(timeout=5)
            except subprocess.TimeoutExpired:
                p.kill()
        shutil.rmtree(work, ignore_errors=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--gobgpd", required=True)
    ap.add_argument("--gobgp", required=True)
    ap.add_argument("--topo", required=True, help="gao or cliqueN")
    ap.add_argument("--policy", choices=["plain", "gr"], default="plain")
    ap.add_argument("--runs", type=int, default=10)
    ap.add_argument("--out", required=True)
    ap.add_argument("--scratch", default=tempfile.gettempdir())
    args = ap.parse_args()
    topo = GAO if args.topo == "gao" else clique(int(args.topo.removeprefix("clique")))
    version = subprocess.run([args.gobgpd, "--version"], capture_output=True, text=True).stdout.strip()
    results = []
    for r in range(args.runs):
        res = one_run(args, topo, r)
        print(json.dumps({k: res[k] for k in ("run", "up", "down", "empty_after_down", "best_after_down")}), flush=True)
        results.append(res)
        time.sleep(0.5)
    with open(args.out, "w") as f:
        json.dump({"topo": topo["id"], "policy": args.policy, "gobgpd": version, "quiet_s": QUIET, "runs": results}, f, indent=1)


if __name__ == "__main__":
    main()

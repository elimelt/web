"""Run the note's first figure on real BGP speakers.

Eight gobgpd processes form the figure's small Internet. For every route the
reader can hear (from provider A, peer P or customer C) and every set of
neighbours to tell, the prefix is announced at its owner and each network's
best path is read back. Then "you" runs you.toml, the policy printed in the
note, as it stands and with parts of it taken out, and is sent routes that it
should refuse.

    unshare -n sh -c 'ip link set lo up; ip addr add 192.0.2.0/24 dev lo;
      python3 run_offers.py --gobgpd PATH --gobgp PATH --out results/offers.json'
"""

import argparse
import itertools
import json
import os
import shutil
import subprocess
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
# Where the route comes from decides which prefix it is: C may only announce its own.
PREFIX = {"A": "203.0.113.0/24", "P": "203.0.113.0/24", "C": "198.51.100.0/24", "you": "192.0.2.0/24"}
PORT = 8705
# In the figure's order, so that a tie goes to the same network (lowest router ID).
NETS = ["A", "E", "B", "P", "you", "C", "X", "Z"]
ASN = {"A": 64501, "E": 64503, "B": 64502, "P": 64510, "you": 64500, "C": 64520, "X": 64531, "Z": 64532}
IP = {"A": "192.0.2.1", "E": "192.0.2.2", "B": "192.0.2.3", "P": "192.0.2.4", "you": "192.0.2.5", "C": "192.0.2.6", "X": "192.0.2.7", "Z": "192.0.2.8"}
SELLS = [("A", "you"), ("B", "you"), ("E", "P"), ("you", "C"), ("A", "X"), ("P", "Z")]
PEERS = [("A", "B"), ("A", "E"), ("B", "E"), ("P", "you")]
OWNER = {"A": "X", "P": "Z", "C": "C"}
# The client dials these through a proxy if one is configured; they are all on this machine.
LOCAL = {**os.environ, "no_proxy": ",".join(IP.values()), "NO_PROXY": ",".join(IP.values())}
PREF = {"customer": 200, "peer": 150, "provider": 100}


def links(me):
    out = {}
    for p, c in SELLS:
        if p == me:
            out[c] = "customer"
        if c == me:
            out[p] = "provider"
    for a, b in PEERS:
        if me in (a, b):
            out[b if a == me else a] = "peer"
    return out


def sessions(me):
    lines = ["[global.config]", f"as = {ASN[me]}", f'router-id = "{IP[me]}"', f"port = {PORT}", f'local-address-list = ["{IP[me]}"]',
             "[global.route-selection-options.config]", "external-compare-router-id = true"]
    for n in links(me):
        lines += ["[[neighbors]]", f'config.neighbor-address = "{IP[n]}"', f"config.peer-as = {ASN[n]}",
                  f'transport.config.local-address = "{IP[me]}"', f"transport.config.remote-port = {PORT}", "timers.config.connect-retry = 1"]
    return "\n".join(lines) + "\n"


def policy(me, told=None):
    """The usual rules, or for `told` an export to exactly those neighbours."""
    rels = links(me)
    lines = []
    for n in rels:
        lines += ["[[defined-sets.neighbor-sets]]", f'neighbor-set-name = "{n}"', f'neighbor-info-list = ["{IP[n]}"]']
    lines += ["[[defined-sets.bgp-defined-sets.community-sets]]", 'community-set-name = "marked"', 'community-list = ["65000:1"]',
              "[[policy-definitions]]", 'name = "in"']
    for n, rel in rels.items():
        lines += ["[[policy-definitions.statements]]", f'conditions.match-neighbor-set.neighbor-set = "{n}"', 'actions.route-disposition = "accept-route"',
                  "[policy-definitions.statements.actions.bgp-actions]", f"set-local-pref = {PREF[rel]}", 'set-community.options = "replace"',
                  f'set-community.set-community-method.communities-list = ["65000:{1 if rel == "customer" else 2}"]']
    lines += ["[[policy-definitions]]", 'name = "out"']
    for n, rel in rels.items():
        if told is not None and n not in told:
            continue
        lines += ["[[policy-definitions.statements]]", f'conditions.match-neighbor-set.neighbor-set = "{n}"', 'actions.route-disposition = "accept-route"']
        if told is None and rel != "customer":
            lines += ['conditions.bgp-conditions.match-community-set.community-set = "marked"']
    lines += ["[global.apply-policy.config]", 'import-policy-list = ["in"]', 'default-import-policy = "accept-route"', 'export-policy-list = ["out"]', 'default-export-policy = "reject-route"']
    return "\n".join(lines) + "\n"


def cli(gobgp, net, *args):
    r = subprocess.run([gobgp, "-u", IP[net], "-p", str(PORT + 1), *args], capture_output=True, text=True, timeout=20, env=LOCAL)
    if r.returncode:
        raise RuntimeError(r.stderr or r.stdout)
    return r.stdout


def best(gobgp, net, prefix):
    rib = json.loads(cli(gobgp, net, "global", "rib", "-a", "ipv4", "-j") or "{}")
    name = {v: k for k, v in ASN.items()}
    for path in rib.get(prefix, []):
        if path.get("best"):
            return [name[x] for a in path["attrs"] if a["type"] == 2 for seg in a.get("as_paths", []) for x in seg.get("asns", [])]
    return None


def world(args, source, your_policy, owner=None, marks=("65000:1",), also=None):
    """`also` names a second network that announces the same prefix."""
    owner = owner or OWNER[source]
    prefix = PREFIX[source]
    work = tempfile.mkdtemp(prefix="offers-")
    procs = []
    try:
        for net in NETS:
            cfg = os.path.join(work, net + ".toml")
            with open(cfg, "w") as f:
                f.write(sessions(net) + (your_policy if net == "you" else policy(net)))
            procs.append(subprocess.Popen([args.gobgpd, "-f", cfg, "--pprof-disable", "--api-hosts", f"{IP[net]}:{PORT + 1}"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
        want = {n: len(links(n)) for n in NETS}
        for _ in range(300):
            time.sleep(0.1)
            try:
                if all(cli(args.gobgp, n, "neighbor").count("Establ") == want[n] for n in NETS):
                    break
            except RuntimeError:
                pass
        else:
            raise RuntimeError("sessions did not come up")
        # The owner's own prefix carries its customers' mark, so it may go to everybody.
        for net in filter(None, (owner, also)):
            cli(args.gobgp, net, "global", "rib", "add", "-a", "ipv4", prefix, *(["community", ",".join(marks)] if marks else []))
        last, since = None, time.time()
        while time.time() - since < 1.0:
            time.sleep(0.1)
            now = {n: best(args.gobgp, n, prefix) for n in NETS}
            if now != last:
                last, since = now, time.time()
        return last
    finally:
        for p in procs:
            p.terminate()
        for p in procs:
            p.wait(timeout=10)
        shutil.rmtree(work, ignore_errors=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--gobgpd", required=True)
    ap.add_argument("--gobgp", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    printed = open(os.path.join(HERE, "you.toml")).read()
    leaky = printed.replace('export-policy-list = ["out"]\n', "").replace('default-export-policy = "reject-route"', 'default-export-policy = "accept-route"')
    assert len(leaky) == len(printed) - len('export-policy-list = ["out"]\n')
    rows = []
    for source in OWNER:
        others = [n for n in ("A", "B", "P", "C") if n != source]
        for k in range(4):
            for told in itertools.combinations(others, k):
                rows.append({"source": source, "told": list(told), "uses": world(args, source, policy("you", told))})
                print(json.dumps(rows[-1]), flush=True)
    config = [{"source": s, "policy": name, "uses": world(args, s, text)} for name, text in (("as printed", printed), ("no export policy", leaky)) for s in OWNER]
    # One line lost: the second export statement no longer asks for the tag.
    unmarked = printed.replace('conditions.bgp-conditions.match-community-set.community-set = "for-everyone"\n', "")
    assert unmarked != printed
    config.append({"source": "A", "policy": "line deleted", "uses": world(args, "A", unmarked)})
    # Your own prefix, added with the tag and without it.
    config.append({"source": "you", "policy": "as printed", "uses": world(args, "you", printed, "you", ("64500:1",))})
    config.append({"source": "you", "policy": "own prefix without the tag", "uses": world(args, "you", printed, "you", ())})
    # A provider that sends you a route with your tag on it, and C announcing X's prefix.
    config.append({"source": "A", "policy": "forged tag", "uses": world(args, "A", printed, "A", ("65000:1", "64500:1"))})
    config.append({"source": "A", "policy": "C claims X's prefix", "uses": world(args, "A", printed, also="C")})
    version = subprocess.run([args.gobgpd, "--version"], capture_output=True, text=True).stdout.strip()
    with open(args.out, "w") as f:
        json.dump({"gobgpd": version, "states": rows, "config": config}, f, indent=1)
    for c in config:
        print(json.dumps(c))


if __name__ == "__main__":
    main()

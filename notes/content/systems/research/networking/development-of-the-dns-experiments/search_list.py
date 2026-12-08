"""Count the DNS queries glibc's stub resolver sends for one getaddrinfo() call.

The search list and ndots come from the LOCALDOMAIN and RES_OPTIONS
environment variables, which glibc reads in res_init(), so /etc/resolv.conf is
left untouched. strace records every sendto()/sendmmsg() payload; the payloads
are parsed as DNS queries to recover each question name and type.

Usage: python3 search_list.py [runs] > search_list.json
"""
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
RUNS = int(sys.argv[1]) if len(sys.argv) > 1 else 5

SEARCH = {
    "none": None,
    "one": "corp.example.com",
    "k8s": "default.svc.cluster.local svc.cluster.local cluster.local",
}
NAMES = ["printr", "www.example.com", "www.example.com."]
NDOTS = [1, 5]
FAMILIES = ["unspec", "inet"]
QTYPE = {1: "A", 28: "AAAA"}


def parse_query(payload: bytes):
    """Question name and type of a DNS query message."""
    i, labels = 12, []
    while payload[i]:
        n = payload[i]
        labels.append(payload[i + 1 : i + 1 + n].decode())
        i += 1 + n
    qtype = int.from_bytes(payload[i + 1 : i + 3], "big")
    return ".".join(labels) + ".", QTYPE.get(qtype, str(qtype))


def trace(name, family, search, ndots):
    env = {k: v for k, v in os.environ.items() if k not in ("LOCALDOMAIN", "RES_OPTIONS")}
    if search is not None:
        env["LOCALDOMAIN"] = search
    env["RES_OPTIONS"] = f"ndots:{ndots}"
    cmd = ["strace", "-f", "-qq", "-xx", "-s", "512", "-e", "trace=sendto,sendmmsg", "-e", "signal=none",
           sys.executable, "-I", os.path.join(HERE, "lookup.py"), name, family]
    p = subprocess.run(cmd, env=env, capture_output=True, text=True)
    queries = []
    for line in p.stderr.splitlines():
        if "sendto" not in line and "sendmmsg" not in line:
            continue
        for hexs in re.findall(r'iov_base="((?:\\x[0-9a-f]{2})+)"', line) or re.findall(r'sendto\(\d+, "((?:\\x[0-9a-f]{2})+)"', line):
            payload = bytes.fromhex(hexs.replace("\\x", ""))
            if len(payload) > 12:
                queries.append(parse_query(payload))
    return p.stdout.strip(), queries


def main():
    out = {"glibc": os.confstr("CS_GNU_LIBC_VERSION"), "runs": RUNS, "cases": []}
    for search_key, search in SEARCH.items():
        for ndots in NDOTS:
            for name in NAMES:
                for fam in FAMILIES:
                    runs = [trace(name, fam, search, ndots) for _ in range(RUNS)]
                    counts = [len(q) for _, q in runs]
                    seqs = {tuple(map(tuple, q)) for _, q in runs}
                    out["cases"].append({
                        "search": search_key, "ndots": ndots, "name": name, "family": fam,
                        "result": runs[0][0], "queries_per_run": counts,
                        "identical_sequences": len(seqs) == 1,
                        "sequence": [f"{n} {t}" for n, t in runs[0][1]],
                    })
    json.dump(out, sys.stdout, indent=1)


if __name__ == "__main__":
    main()

"""Counts in Loghub's sample of a real OpenSSH server log, for two notes.

Usage: python3 -I ssh_log.py OpenSSH_2k.log > ssh_log.txt

The file is https://github.com/logpai/loghub, OpenSSH/OpenSSH_2k.log at commit
dd61d0952749ee7963bde24220d1be5ede023033. It isn't stored here, and addresses
are cut to their first two bytes, because they may belong to people.
Cite: Zhu, He, He, Liu, Lyu, "Loghub: A Large Collection of System Log Datasets
for AI-driven Log Analytics", ISSRE 2023.
"""
import collections
import hashlib
import re
import sys

SHA256 = "1e4912727fa88245113d41b16a0cd25ceadba7f931e1c406542885b91254264f"
LINE = re.compile(r"\w+ +\d+ (\d\d):(\d\d):(\d\d) \S+ sshd\[(\d+)\]: (.*)")
ADDRESS = re.compile(r"\b\d+\.\d+\.\d+\.\d+\b")
FAILED = re.compile(r"Failed password for (invalid user )?(.*?) from (\S+) port")
REPEATED = re.compile(r"message repeated (\d+) times: \[ ")
PAM_MORE = re.compile(r"PAM (\d+) more authentication failure")


def mask(address):
    return ".".join(address.split(".")[:2]) + ".x.x"


def clock(t):
    return f"{t // 3600:02}:{t // 60 % 60:02}:{t % 60:02}"


def first_over(times, limit, window):
    """The time of the attempt that completes `limit` within `window` seconds."""
    for a, b in zip(times, times[limit - 1:]):
        if b - a <= window:
            return b
    return None


def main(path):
    raw = open(path, "rb").read()
    assert hashlib.sha256(raw).hexdigest() == SHA256, "another file"
    rows = [LINE.fullmatch(line.rstrip("\r")) for line in raw.decode().split("\n")]
    rows = [(int(h) * 3600 + int(m) * 60 + int(s), int(pid), text) for h, m, s, pid, text in (r.groups() for r in rows)]
    print(f"{len(rows)} lines, {clock(rows[0][0])} to {clock(rows[-1][0])}")

    source = collections.defaultdict(set)
    for _, pid, text in rows:
        source[pid] |= set(ADDRESS.findall(text))
    print(f"{len(source)} process ids; addresses per id: {dict(collections.Counter(map(len, source.values())))}")
    print(f"{len(set.union(*source.values()))} addresses")

    attempts, names, known = collections.defaultdict(list), collections.defaultdict(set), collections.Counter()
    lines = 0
    for t, pid, text in rows:
        m = FAILED.search(text)
        if not m:
            continue
        lines += 1
        r = REPEATED.match(text)
        times = int(r[1]) if r else 1
        attempts[m[3]] += [t] * times
        names[m[3]].add(m[2])
        known["no such account" if m[1] else "existing account"] += times
        if not m[1]:
            known["root" if m[2] == "root" else "another existing account"] += times
    total = sum(map(len, attempts.values()))
    print(f"{lines} lines with 'Failed password', {total} failed attempts by {len(attempts)} addresses: {dict(known)}")
    pam = sum("authentication failure; " in x and not PAM_MORE.match(x) for _, _, x in rows) + sum(int(m[1]) for _, _, x in rows if (m := PAM_MORE.match(x)))
    print(f"PAM's own count of failures: {pam}")
    print(f"accepted: {sum('Accepted ' in x for _, _, x in rows)}\n")

    connections = collections.Counter(next(iter(a)) for a in source.values())
    print("address         connections  failed  names  first     last      5 within 10 min")
    for a, times in sorted(attempts.items(), key=lambda kv: -len(kv[1])):
        over = first_over(times, 5, 600)
        print(f"{mask(a):15} {connections[a]:11} {len(times):7} {len(names[a]):6}  {clock(times[0])}  {clock(times[-1])}  {clock(over) if over else '-'}")

    rest = sorted(attempts, key=lambda a: -len(attempts[a]))[3:]
    print(f"\nall but the first three: {len(rest)} addresses, {sum(connections[a] for a in rest)} connections, {sum(len(attempts[a]) for a in rest)} failed")
    print("\nfailures within 10 min  addresses reported  their attempts  attempts before the report")
    for limit in (3, 5, 10, 20, 50):
        hit = {a: first_over(ts, limit, 600) for a, ts in attempts.items()}
        hit = {a: t for a, t in hit.items() if t is not None}
        # the attempts up to and including the one that completes the count
        until = sum(next(i for i in range(limit - 1, len(attempts[a])) if attempts[a][i] - attempts[a][i - limit + 1] <= 600) + 1 for a in hit)
        print(f"{limit:22} {len(hit):19} {sum(len(attempts[a]) for a in hit):15} {until:27}")

    lone = [(pid, [x for _, p, x in rows if p == pid]) for pid in source if any("Accepted " in x or "disconnected by user" in x for _, p, x in rows if p == pid)]
    print("\nprocess ids of the one session:", [(pid, len(x)) for pid, x in lone])
    there = next(iter(source[lone[0][0]]))
    print(f"earlier lines from that address: {sum(there in x for _, p, x in rows if p not in [l[0] for l in lone])}")
    user = re.search(r"Accepted password for (\S+)", " ".join(lone[0][1]))[1]
    print(f"failed attempts on that account: {sum(user in n for n in names.values())}")


main(sys.argv[1])

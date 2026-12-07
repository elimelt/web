"""Summarize commit_cost.py output: for each protocol and N, the mean and
standard deviation across repetitions of the per-repetition median commit
latency and lock hold, the 99th percentile of commit latency, and the message
and forced-write counts per transaction.

Run:  python3 summarize.py cost.json > cost.txt
"""

import json
import statistics
import sys


def q(xs, p):
    s = sorted(xs)
    return s[min(len(s) - 1, int(p * len(s)))]


def main():
    data = json.load(open(sys.argv[1]))
    env = data["env"]
    fs = [q(rep["fsync_us"], 0.5) for rep in data["reps"]]
    print(f"# {env}")
    print(f"# fdatasync median per repetition (us): {', '.join(f'{x:.1f}' for x in fs)}")
    rows = {}
    for rep in data["reps"]:
        for r in rep["runs"]:
            rows.setdefault((r["protocol"], r["n"]), []).append(r)
    print(f"{'protocol':8s} {'N':>2s} {'msgs':>5s} {'forced':>6s} {'latency p50 us':>16s} {'p99 us':>12s} {'hold p50 us':>16s}")
    for (p, n) in sorted(rows, key=lambda k: (["2pc", "3pc", "paxos"].index(k[0]), k[1])):
        rs = rows[(p, n)]
        lat = [q(r["latency_us"], 0.5) for r in rs]
        p99 = [q(r["latency_us"], 0.99) for r in rs]
        hold = [q(r["hold_us"], 0.5) for r in rs]
        sd = lambda xs: statistics.stdev(xs) if len(xs) > 1 else 0.0
        print(f"{p:8s} {n:2d} {rs[0]['messages_per_txn']:5.0f} {statistics.mean(r['forced_per_txn'] for r in rs):6.1f}"
              f" {statistics.mean(lat):8.0f} ± {sd(lat):4.0f} {statistics.mean(p99):6.0f} ± {sd(p99):4.0f}"
              f" {statistics.mean(hold):8.0f} ± {sd(hold):4.0f}")


if __name__ == "__main__":
    main()

"""Reads the logs of `run.sh moves` and counts, for each change of CPU, the
packets that were worked on after a later one. Writes moves.json.

  python3 overtaken.py <folder with moves.jsonl and the logs>
"""
import bisect
import json
import statistics
import sys

folder = sys.argv[1]


def read(path):
    moves, events = [], []
    for line in open(path):
        if line.startswith("move"):
            moves.append(int(line.split()[1]))
        else:
            ns, _, seq, cpu = map(int, line.split())
            events.append((ns, seq, cpu))
    return moves, events


def late(events):
    highest, n = -1, 0
    for _, seq, _ in events:
        if seq < highest:
            n += 1
        else:
            highest = seq
    return n


runs = [json.loads(line) for line in open(f"{folder}/moves.jsonl")]
out = {"most": runs[0]["most"], "loads": [], "shown": []}
for tenths in (5, 9, 15):
    counts, share = [], []
    for i in (1, 2, 3):
        moves, events = read(f"{folder}/log-{tenths}-{i}.txt")
        share.append(late(events) / len(events))
        times = [e[0] for e in events]
        one = []
        for m in moves:
            at = bisect.bisect(times, m)
            if at < 100 or at > len(events) - 8000:
                continue
            one.append((late(events[bisect.bisect(times, m - 4_000_000):bisect.bisect(times, m + 5_000_000)]), m))
        counts += [n for n, _ in one]
        if i == 2 and tenths != 9:
            # the change with the median count is the one that the page draws
            n, m = sorted(one)[len(one) // 2]
            window = [e for e in events if m - 600_000 <= e[0] <= m + 1_400_000]
            first = window[0][1]
            lines = {}
            for ns, seq, cpu in window:
                lines.setdefault(cpu, []).append([round((ns - m) / 1000, 1), seq - first])
            thin = {c: p[::20] + ([p[-1]] if len(p) % 20 != 1 else []) for c, p in lines.items()}
            out["shown"].append({"tenths": tenths, "late": n, "cpus": [{"cpu": c, "points": thin[c]} for c in sorted(thin, key=lambda c: thin[c][0][0])]})
    counts.sort()
    out["loads"].append({"tenths": tenths, "changes": len(counts), "median": statistics.median(counts), "p90": counts[len(counts) * 9 // 10], "max": counts[-1], "share": [round(s, 5) for s in share]})
json.dump(out, open("moves.json", "w"), separators=(",", ":"))
print(json.dumps(out["loads"], indent=1))

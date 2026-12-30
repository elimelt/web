"""Turns the raw stamps of run.sh into one row per answer, and the rows into
the numbers and the figure data of the note.

    reduce.py rows <day>:raw-*.jsonl ... > rows.csv  # ns since the interrupt
    reduce.py summary rows.csv > results.json
    reduce.py figure rows.csv > paths.json
"""
import csv
import gzip
import json
import statistics
import sys

MARKS = ["irq_end", "softirq", "gro", "stack", "ready", "waking", "ipi_send",
         "ipi_arrive", "runnable", "switch", "received", "back", "poll_end",
         "softirq_end", "beat"]
WAYS = ["sleep-other", "awake-other", "spin-other",
        "sleep-same", "awake-same", "spin-same"]


def row(a):
    """The marks of one answer, or the reason it is left out."""
    s = a["stamps"]
    if a["stamped"] == "irq":
        irqs = [t for name, t, *_ in s if name == "irq" and t < a["rtt"]]
        if len(irqs) != 1:
            return "another interrupt before the answer was read"
        return {"back": a["rtt"] - irqs[0], "rtt": a["rtt"]}

    at = [i for i, (name, *_) in enumerate(s) if name == "stack"]
    if len(at) != 1:
        return "not one answer in the stamps"
    k = at[0]
    cpu, skb = s[k][2], s[k][3]

    def before(name, i, ok=lambda e: True):
        for j in range(i - 1, -1, -1):
            if s[j][0] == name and s[j][2] == cpu and ok(s[j]):
                return j

    def after(name, i, ok=lambda e: True):
        for j in range(i + 1, len(s)):
            if s[j][0] == name and ok(s[j]):
                return s[j][1]

    gro = before("gro", k, lambda e: e[3] == skb)
    soft = before("softirq", k)
    irq = before("irq", k)
    if None in (gro, soft, irq) or not irq < soft < gro:
        return "came in while the kernel was already polling"
    if any(e[0] == "gro" for e in s[soft:gro]):
        return "not the first packet of its poll"

    ready = after("ready", k)
    waking = after("waking", k)
    out = {"irq_end": after("irq_end", irq), "softirq": s[soft][1],
           "gro": s[gro][1], "stack": s[k][1], "ready": ready,
           "poll_end": after("poll_end", k), "softirq_end": after("softirq_end", k, lambda e: e[2] == cpu),
           "received": after("received", k), "back": a["rtt"]}
    if a["way"].startswith("spin"):
        # A program that polls is never woken; nothing else may be running it.
        pass
    else:
        if waking is None:
            return "the reader was not asleep"
        w = next(i for i, e in enumerate(s) if e[0] == "waking" and i > k)
        out |= {"waking": waking, "ipi_send": after("ipi_send", w),
                "ipi_arrive": after("ipi_arrive", w),
                "runnable": after("runnable", w), "switch": after("switch", w)}
        if out["switch"] is None:
            return "no switch to the reader"
    if out["received"] is None:
        return "recv() left no stamp"
    # An IPI that comes after recv() has returned is about something else.
    for m in ("ipi_send", "ipi_arrive", "runnable"):
        if out.get(m) is not None and out[m] > a["rtt"]:
            del out[m]
    zero = s[irq][1]
    if a["way"].startswith("awake") and "beat" in a:
        out["beat"] = a["beat"]
    return {m: t - zero for m, t in out.items() if t is not None} | {"rtt": a["rtt"]}


def rows(paths):
    """Each path is <day>:<file>."""
    out = csv.writer(sys.stdout, lineterminator="\n")
    out.writerow(["day", "way", "stamped", "round", "rtt"] + MARKS)
    dropped = {}
    for day, path in (p.split(":") for p in paths):
        for line in open(path):
            a = json.loads(line)
            if a["way"] not in WAYS:   # a seventh way, tried on the first day only
                continue
            r = row(a)
            if isinstance(r, str):
                key = (day, a["way"], a["stamped"], r)
                dropped[key] = dropped.get(key, 0) + 1
                continue
            out.writerow([day, a["way"], a["stamped"], a["round"], r["rtt"]] + [r.get(m, "") for m in MARKS])
    for key, n in sorted(dropped.items()):
        print(n, *key, sep="\t", file=sys.stderr)


def load(path):
    got = {}
    for r in csv.DictReader((gzip.open if path.endswith(".gz") else open)(path, "rt")):
        marks = {m: int(r[m]) for m in MARKS + ["rtt"] if r[m]}
        got.setdefault((r["day"], r["way"], r["stamped"]), []).append((int(r["round"]), marks))
    return got


def pct(xs, p):
    """The smallest value with at least p percent of xs at or below it."""
    xs = sorted(xs)
    return xs[max(0, -(-p * len(xs) // 100) - 1)]


STEPS = [("irq", "ready"), ("ready", "ipi_send"), ("ipi_send", "ipi_arrive"), ("ipi_send", "runnable"),
         ("ipi_send", "poll_end"), ("ipi_send", "beat"), ("beat", "ipi_arrive"), ("ipi_arrive", "switch"),
         ("ready", "switch"), ("switch", "back"), ("ready", "back"), ("ready", "poll_end")]


def summary(path):
    out = {}
    for (day, way, stamped), xs in sorted(load(path).items()):
        by_round = {}
        for r, m in xs:
            by_round.setdefault(r, []).append(m["back"])
        backs = [m["back"] for _, m in xs]
        o = {"answers": len(xs), "back": {f"p{p}": pct(backs, p) for p in (10, 50, 90)},
             "round_medians": [int(statistics.median(v)) for _, v in sorted(by_round.items())],
             "over_100_us": [sum(b > 100_000 for b in v) for _, v in sorted(by_round.items())],
             "round_trip": int(statistics.median(m["rtt"] for _, m in xs))}
        if stamped == "all":
            o["steps"] = {}
            for a, b in STEPS:
                d = [m[b] - m.get(a, 0) for _, m in xs if b in m and (a == "irq" or a in m)]
                if d:
                    o["steps"][f"{a}>{b}"] = int(statistics.median(d))
        out[f"{day} {way} {stamped}"] = o
    print(json.dumps(out, indent=1))


def typical(xs):
    """Of the middle tenth by total time, the answer whose marks lie nearest
    to the medians of all answers."""
    marks = [k for k in MARKS if k != "beat"]
    mid = [statistics.median(m[k] for m in xs if k in m) for k in marks]
    tenth = xs[45 * len(xs) // 100:55 * len(xs) // 100]
    return min(tenth, key=lambda m: sum(abs(m[k] - t) for k, t in zip(marks, mid)))


SHOWN = ["ready", "ipi_send", "ipi_arrive", "switch", "received", "back", "poll_end"]


def told(way, m):
    """False for the few answers where CPU 1 was up already and ran the reader
    before the interrupt came."""
    return way not in ("sleep-other", "awake-other") or ("ipi_send" in m and "ipi_arrive" in m and m["ipi_arrive"] < m["switch"])


def figure(path):
    """For each way of waiting, the answers in order of their total, and the
    average time line of the 40 around every fifth percentile."""
    got, out = load(path), {"shown": SHOWN, "answers": 0, "ways": {}}
    for way in WAYS:
        xs = sorted((m for _, m in got["29", way, "all"]), key=lambda m: m["back"])
        n, out["ways"][way] = len(xs), []
        out["answers"] = n
        for p in range(5, 100, 5):
            near = [m for m in xs[n * p // 100 - n // 40:n * p // 100 + n // 40] if told(way, m)]
            out["ways"][way].append([round(statistics.mean(m[k] for m in near)) if k in near[0] else None for k in SHOWN])
    xs = sorted((m for _, m in got["29", "sleep-other", "all"]), key=lambda m: m["back"])
    out["typical"] = {k: v for k, v in typical([m for m in xs if len(m) == len(MARKS)]).items() if k != "rtt"}
    print(json.dumps(out, separators=(",", ":")))


if __name__ == "__main__":
    what, *paths = sys.argv[1:]
    {"rows": rows, "summary": lambda p: summary(p[0]), "figure": lambda p: figure(p[0])}[what](paths)

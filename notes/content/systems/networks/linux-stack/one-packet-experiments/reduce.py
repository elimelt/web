"""Turns the raw stamps of run.sh into one row per answer, and the rows into
the numbers and the figure data of the note.

    reduce.py rows raw-*.jsonl > rows.csv      # nanoseconds since the interrupt
    reduce.py summary rows.csv > results.json
    reduce.py figure rows.csv > paths.json     # one recorded answer per percentile
"""
import csv
import gzip
import json
import statistics
import sys

MARKS = ["irq_end", "softirq", "gro", "stack", "ready", "waking", "ipi_send",
         "ipi_arrive", "runnable", "switch", "received", "back", "poll_end",
         "softirq_end"]
WAYS = ["sleep-other", "awake-other", "busy-other", "spin-other",
        "sleep-same", "awake-same", "spin-same"]


def row(a):
    """The marks of one answer, or the reason it is left out."""
    s = a["stamps"]
    if a["stamped"] == "irq":
        irqs = [t for name, t, *_ in s if name == "irq" and t < a["rtt"]]
        if len(irqs) != 1:
            return "another interrupt before the answer was read"
        return {"back": a["rtt"] - irqs[0]}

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
    return {m: t - zero for m, t in out.items() if t is not None}


def rows(paths):
    out = csv.writer(sys.stdout, lineterminator="\n")
    out.writerow(["way", "stamped", "round"] + MARKS)
    dropped = {}
    for path in paths:
        for line in open(path):
            a = json.loads(line)
            r = row(a)
            if isinstance(r, str):
                key = (a["way"], a["stamped"], r)
                dropped[key] = dropped.get(key, 0) + 1
                continue
            out.writerow([a["way"], a["stamped"], a["round"]] + [r.get(m, "") for m in MARKS])
    for key, n in sorted(dropped.items()):
        print(n, *key, sep="\t", file=sys.stderr)


def load(path):
    got = {}
    for r in csv.DictReader((gzip.open if path.endswith(".gz") else open)(path, "rt")):
        marks = {m: int(r[m]) for m in MARKS if r[m]}
        got.setdefault((r["way"], r["stamped"]), []).append((int(r["round"]), marks))
    return got


def pct(xs, p):
    """The smallest value with at least p percent of xs at or below it."""
    xs = sorted(xs)
    return xs[max(0, -(-p * len(xs) // 100) - 1)]


def summary(path):
    got, out = load(path), {}
    for (way, stamped), xs in sorted(got.items()):
        backs = [m["back"] for _, m in xs]
        by_round = {}
        for r, m in xs:
            by_round.setdefault(r, []).append(m["back"])
        meds = [statistics.median(v) for v in by_round.values()]
        o = {"answers": len(xs), "back": {f"p{p}": pct(backs, p) for p in (10, 50, 90, 99)},
             "round_medians": [min(meds), max(meds)]}
        if stamped == "all":
            def med(a, b, xs=xs):
                d = [m[b] - m.get(a, 0) for _, m in xs if b in m and (a == "irq" or a in m)]
                return int(statistics.median(d)) if d else None
            steps = [("irq", "softirq"), ("softirq", "gro"), ("gro", "stack"), ("stack", "ready"),
                     ("irq", "ready"), ("ready", "waking"), ("waking", "ipi_send"), ("ipi_send", "ipi_arrive"),
                     ("ipi_arrive", "runnable"), ("ipi_arrive", "switch"), ("waking", "runnable"), ("runnable", "switch"),
                     ("ready", "switch"), ("switch", "received"), ("ready", "received"), ("received", "back"),
                     ("waking", "poll_end"), ("ready", "poll_end"), ("irq", "softirq_end")]
            o["steps"] = {f"{a}>{b}": med(a, b) for a, b in steps}
        out[f"{way}/{stamped}"] = o
    print(json.dumps(out, indent=1))


def typical(xs):
    """Of the middle tenth by total time, the answer whose marks lie nearest
    to the medians of all answers."""
    mid = [statistics.median(m[k] for m in xs if k in m) for k in MARKS]
    tenth = xs[45 * len(xs) // 100:55 * len(xs) // 100]
    return min(tenth, key=lambda m: sum(abs(m[k] - t) for k, t in zip(MARKS, mid)))


def figure(path):
    """For each way of reading, the answer at each whole percentile of the
    total: 99 recorded answers, not averages. And one typical answer."""
    got, out = load(path), {"marks": MARKS, "ways": {}}
    for way in WAYS:
        xs = sorted((m for _, m in got[way, "all"]), key=lambda m: m["back"])
        pick = [xs[max(0, -(-p * len(xs) // 100) - 1)] for p in range(1, 100)]
        out["ways"][way] = {"answers": len(xs), "at": [[m.get(k) for k in MARKS] for m in pick]}
    xs = sorted((m for _, m in got["sleep-other", "all"]), key=lambda m: m["back"])
    out["typical"] = [typical([m for m in xs if len(m) == len(MARKS)]).get(k) for k in MARKS]
    print(json.dumps(out, separators=(",", ":")))


if __name__ == "__main__":
    what, *paths = sys.argv[1:]
    {"rows": rows, "summary": lambda p: summary(p[0]), "figure": lambda p: figure(p[0])}[what](paths)

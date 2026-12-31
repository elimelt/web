"""Prints the tables of the note and the numbers around them."""
import json
import math
import random
import statistics


def mean(xs):
    return 100 * sum(xs) / len(xs)


rows = json.load(open("stale-delay.json"))
print("accuracy after 1,000 updates, five seeds: at the rate that was best with")
print("no delay, and at the best rate for the delay")
for name in ("sgd", "momentum", "adam"):
    acc = {(r["delay"], r["rate"]): mean(r["acc"]) for r in rows if r["optimizer"] == name}
    rates = sorted({k[1] for k in acc})
    first = max(rates, key=lambda q: acc[0, q])
    for d in (0, 1, 3, 7, 15):
        best = max(rates, key=lambda q: acc[d, q])
        print(f"  {name:9} {d:2} late  {acc[d, first]:5.1f} at {first:g}   {acc[d, best]:5.1f} at {best:g}")

print("the rates of Dai et al.: SGD 0.01, momentum 0.01 (ours 0.008), Adam 0.001")
for name, rate in (("sgd", 0.01), ("momentum", 0.008), ("adam", 0.001)):
    got = {r["delay"]: mean(r["acc"]) for r in rows if r["optimizer"] == name and abs(r["rate"] / rate - 1) < 1e-6}
    print(f"  {name:9}", {d: round(a, 1) for d, a in got.items()})

rows = json.load(open("stale-race.json"))
print("race: one worker twice as slow, accuracy after simulated seconds, best rate")
print("for the last mark, three seeds (lowest to highest)")
for n in (4, 16):
    for name in ("sgd", "adam"):
        for bound in (0, 3, None):
            runs = [r for r in rows if (r["n"], r["optimizer"], r["bound"]) == (n, name, bound)]
            best = max(runs, key=lambda r: sum(a[-1] for a in r["acc"]))
            last = [100 * a[-1] for a in best["acc"]]
            print(f"  {n:2} {name:5} bound {str(bound):4} rate {best['rate']:<9g}",
                  " ".join(f"{t // 1000}s {mean([a[i] for a in best['acc']]):.1f}" for i, t in enumerate(best["marks_ms"])),
                  f"({min(last):.1f} to {max(last):.1f})  gradients {round(sum(best['gradients']) / 3)}",
                  f"updates {best['updates'][0]} late {best['mean_delay'][0]}")


def crossing(curve, marks, target):
    """Where a curve first reaches target, by a straight line between marks."""
    before, at = 10.0, 0
    for y, x in zip(curve, marks):
        if y >= target:
            return at + (x - at) * (target - before) / (y - before)
        before, at = y, x


def columns(runs):
    return [mean(c) for c in zip(*runs)]


print("gradients and simulated seconds until the mean of five seeds reaches an")
print("accuracy, at the rate that gets there first")
rows, alone = json.load(open("stale-reach.json")), json.load(open("stale-alone.json"))
for name in ("sgd", "adam"):
    for target in (75, 78):
        got = [(crossing(columns(r["acc"]), r["marks_gradients"], target), r["rate"])
               for r in alone if r["optimizer"] == name]
        g, rate = min(x for x in got if x[0])
        print(f"  {name:5} {target}%  one worker, on time   {g:6.0f}          rate {rate:g}")
        for n in (4, 16):
            for bound in (0, None):
                got = []
                for r in rows:
                    if (r["n"], r["optimizer"], r["bound"]) == (n, name, bound):
                        t = crossing(columns(r["acc"]), r["marks_ms"], target)
                        if t:
                            got.append((t / 1000, sum(r["gradients"]) / 5 * t / r["marks_ms"][-1], r["rate"]))
                t, g, rate = min(got)
                print(f"  {name:5} {target}%  {n:2} workers {'in step ' if bound == 0 else 'no bound'}   {g:6.0f}  {t:4.1f} s  rate {rate:g}")



def gradients(name, n, bound, pick, target=75):
    """Gradients and milliseconds to the target with these seeds, at the fastest rate."""
    got = []
    for r in rows:
        if (r["n"], r["optimizer"], r["bound"]) == (n, name, bound):
            t = crossing(columns([r["acc"][i] for i in pick]), r["marks_ms"], target)
            if t:
                got.append((t, sum(r["gradients"]) / 5 * t / r["marks_ms"][-1]))
    return min(got)


def lone(name, pick, target=75):
    got = [crossing(columns([r["acc"][i] for i in pick]), r["marks_gradients"], target)
           for r in alone if r["optimizer"] == name]
    return min(g for g in got if g)


random.seed(1)
draws = [[random.randrange(5) for _ in range(5)] for _ in range(2000)]
print("seeds drawn again 2,000 times, 75%: 5%, middle and 95%")
for name in ("sgd", "adam"):
    ratios = {"time, no bound / in step, 4": [], "time, no bound / in step, 16": [],
              "gradients, averaging 16 / alone": [], "gradients, 15 late / alone": []}
    for pick in draws:
        for n in (4, 16):
            step, free = gradients(name, n, 0, pick), gradients(name, n, None, pick)
            ratios[f"time, no bound / in step, {n}"].append(free[0] / step[0])
        ratios["gradients, averaging 16 / alone"].append(step[1] / lone(name, pick))
        ratios["gradients, 15 late / alone"].append(free[1] / lone(name, pick))
    for what, q in ratios.items():
        q.sort()
        print(f"  {name:5} {what:32}", " ".join(f"{q[int(len(q) * p)]:.2f}" for p in (0.05, 0.5, 0.95)))


def own_ratios(name, n, target=75):
    """Each seed's time without a bound over its time in step, at the rates above."""
    times = []
    for bound in (None, 0):
        runs = [r for r in rows if (r["n"], r["optimizer"], r["bound"]) == (n, name, bound)]
        reach = [(crossing(columns(r["acc"]), r["marks_ms"], target), r["rate"], r) for r in runs]
        best = min(x for x in reach if x[0])[2]
        times.append([crossing([100 * y for y in a], best["marks_ms"], target) for a in best["acc"]])
    return [free / step for free, step in zip(*times)]


print("t intervals from the logarithms of the five seeds' own ratios, 90%")
for name in ("sgd", "adam"):
    for n in (4, 16):
        logs = [math.log(q) for q in own_ratios(name, n)]
        middle = statistics.mean(logs)
        half = 2.132 * statistics.stdev(logs) / math.sqrt(5)  # 95% point of t, 4 degrees of freedom
        print(f"  {name:5} {n:2} workers", " ".join(f"{math.exp(middle + k * half):.2f}" for k in (-1, 0, 1)))

print("largest rate at which Adam learns with every seed, by updates late")
print(" ", {r["delay"]: r["rate"] for r in json.load(open("stale-limit-adam.json")) if r["learns"]})

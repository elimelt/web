"""Prints the tables of the note from stale-delay.json and stale-race.json."""
import json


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

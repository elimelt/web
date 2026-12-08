"""Tables for the note from analyze.py's summary.json.

Usage: python3 summarize.py summary.json
"""

import json
import statistics
import sys
from collections import defaultdict


def ms(xs):
    m = statistics.mean(xs)
    s = statistics.stdev(xs) if len(xs) > 1 else 0.0
    return f"{m:.0f} ± {s:.0f}"


def main():
    runs = json.load(open(sys.argv[1]))
    groups = defaultdict(list)
    for r in runs:
        groups[(r["d"], r["tau"])].append(r)
    print("d  tau  runs  spread_us(mean±sd)  [min,max]  bound_thm_xi_max_us  bound_thm_xi_p99_us  "
          "2kappa_tau_us  delay p50/p99/max_us  safe_mu_ext_us(max)")
    for (d, tau), rs in sorted(groups.items()):
        sp = [r["spread_max_us"] for r in rs]
        print(
            f"{d}  {tau:<4} {len(rs)}  {ms(sp):>12}  [{min(sp):.0f},{max(sp):.0f}]  "
            f"{ms([r['bound_thm_us'] for r in rs]):>14}  {ms([r['bound_thm_p99_us'] for r in rs]):>12}  "
            f"{2 * rs[0]['kappa'] * tau * 1e6:.0f}  "
            f"{statistics.median([r['delay_us']['p50'] for r in rs]):.0f}/"
            f"{statistics.median([r['delay_us']['p99'] for r in rs]):.0f}/"
            f"{max(r['delay_us']['max'] for r in rs):.0f}  "
            f"{max(r['mu_ext_safe_us'] for r in rs):.0f}"
        )
    allr = runs
    print()
    print("runs:", len(allr), "messages:", sum(r["messages"] for r in allr), "lost:", sum(r["lost"] for r in allr))
    print("min delay over all runs (us): %.1f" % min(r["delay_us"]["min"] for r in allr))
    print("median of per-run p50 delay (us): %.1f" % statistics.median(r["delay_us"]["p50"] for r in allr))
    print("per-run p99 delay range (us): %.0f to %.0f" % (min(r["delay_us"]["p99"] for r in allr), max(r["delay_us"]["p99"] for r in allr)))
    print("per-run max delay range (us): %.0f to %.0f" % (min(r["delay_us"]["max"] for r in allr), max(r["delay_us"]["max"] for r in allr)))
    print("spread > bound(xi max) in runs:", sum(r["spread_max_us"] > r["bound_thm_us"] for r in allr))
    print("spread > bound(xi p99) in runs:", sum(r["spread_max_us"] > r["bound_thm_p99_us"] for r in allr))
    print("max |safe mu_ext - spread/(1-kappa)| (us): %.3f" % max(abs(r["mu_ext_safe_us"] - r["spread_over_1mk_us"]) for r in allr))
    print("safe mu_ext <= spread/(1-kappa) in all runs:", all(r["mu_ext_safe_us"] <= r["spread_over_1mk_us"] + 1e-3 for r in allr))
    print("max rebuild mismatch (ns): %.3g" % max(r["rebuild_mismatch_ns"] for r in allr))
    print("ratio spread / bound(xi max): %.3f to %.3f" % (min(r["spread_max_us"] / r["bound_thm_us"] for r in allr), max(r["spread_max_us"] / r["bound_thm_us"] for r in allr)))


if __name__ == "__main__":
    main()

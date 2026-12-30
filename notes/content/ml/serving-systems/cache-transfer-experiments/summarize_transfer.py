"""Medians of paced_transfer.py's runs against the formula.

    python summarize_transfer.py paced_transfer.json

Waits are seconds after the last layer, as a share of that run's prefill time.
"formula" takes all layers as equally long. "own layers" feeds the formula the
times at which that run's layers were really ready.
"""

import json
import sys
from collections import defaultdict

import numpy as np


def formula(speed, layers, by_layer):
    wire = 1 / speed
    if not by_layer:
        return wire
    return wire / layers if wire <= 1 else wire - 1 + 1 / layers


def own_layers(run, layers):
    """Last byte's time if the wire is exact: the worst layer decides."""
    ready, wire = run["ready"], run["prefill"] / run["speed"]
    if not run["by_layer"]:
        return wire / ready[-1]
    end = max(r + wire * (layers - i) / layers for i, r in enumerate(ready))
    return (end - ready[-1]) / ready[-1]


def main():
    d = json.load(open(sys.argv[1]))
    groups = defaultdict(list)
    for r in d["runs"]:
        groups[r["by_layer"], r["speed"]].append(r)
    prefill = [r["ready"][-1] for r in d["runs"]]
    q = np.percentile(prefill, [25, 50, 75])
    print(d["machine"], "|", d["software"], "|", d["date"])
    print(f"{len(d['runs'])} runs, prefill {q[1]*1000:.0f} ms (quartiles {q[0]*1000:.0f} to {q[2]*1000:.0f}), "
          f"{d['bytes']/1e6:.1f} MB, {d['bytes']/q[1]/1e6:.0f} MB/s of K,V")
    slow = [np.median([r["ready"][-1] for r in d["runs"] if r["by_layer"] == b]) for b in (False, True)]
    print(f"prefill while nothing is sent {slow[0]*1000:.0f} ms, while sending by layer {slow[1]*1000:.0f} ms")
    print("                wait after prefill / prefill")
    print("how       wire | median (quartiles)     | formula | own layers")
    worst = 0
    for (by_layer, speed), rs in sorted(groups.items()):
        w = [(r["end"] - r["ready"][-1]) / r["ready"][-1] for r in rs]
        a, m, b = np.percentile(w, [25, 50, 75])
        worst = max(worst, abs(m - formula(speed, d["layers"], by_layer)))
        own = np.median([own_layers(r, d["layers"]) for r in rs])
        print(f"{'by layer' if by_layer else 'whole':8} {speed:4}x | {m:5.3f} ({a:5.3f} to {b:5.3f}) |"
              f"  {formula(speed, d['layers'], by_layer):5.3f}  | {own:5.3f}")

    print(f"largest distance of a median from the formula: {worst:.3f}")


if __name__ == "__main__":
    main()

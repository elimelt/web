"""Simulated announcement and withdrawal on the GoBGP topologies, with MRAI
0 s and 30 s, and 30 s with withdrawals sent at once, 20 seeds each (bgpsim.py; per-message delay 5 to 25 ms).

    python3 sweep_sim.py > sim_summary.json
"""

import json
import os
import statistics
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bgpsim import scenario  # noqa: E402
from topologies import GAO, clique  # noqa: E402

SEEDS = range(1, 21)


def summary(xs):
    return {"median": statistics.median(xs), "min": min(xs), "max": max(xs)}


def main():
    configs = [(clique(n), "plain") for n in range(3, 9)] + [(GAO, "gr"), (GAO, "plain")]
    out = []
    for topo, policy in configs:
        for event in ("announce", "withdraw"):
            for mrai, at_once in ((0, False), (30, False), (30, True)):
                sent, wd, settle = [], [], []
                for seed in SEEDS:
                    sim, _ = scenario(topo, policy, event, mrai, seed, at_once)
                    sent.append(sim.sent)
                    wd.append(sim.withdrawals_sent)
                    settle.append(round(sim.last_delivery, 4))
                out.append({"topo": topo["id"], "policy": policy, "event": event, "mrai": mrai, "withdraw_at_once": at_once, "seeds": len(SEEDS),
                            "updates": summary(sent), "announcements": summary([s - w for s, w in zip(sent, wd)]),
                            "withdrawals": summary(wd), "settle_s": summary(settle)})
    json.dump(out, sys.stdout, indent=1)


if __name__ == "__main__":
    main()

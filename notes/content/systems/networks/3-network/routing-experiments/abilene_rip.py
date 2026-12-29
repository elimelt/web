"""New York falls off Abilene: RIP with its real timers, 500 random seeds.

    python3 abilene_rip.py <Abilene.graphml> [out.json]

Abilene (Topology Zoo, February 2005) with Chicago - New York already out of
service. At t = 0 Washington - New York fails as well, so nobody can reach New
York. rip_async.py plays RFC 2453: updates every 30 s (+-5 s), 180 s timeouts,
split horizon off, on, or with poisoned reverse, triggered updates off or on.
Settling is the last change of any route to New York.
"""
import json, os, statistics, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import rip_async, zoo

CHICAGO, WASHINGTON, NEW_YORK = 8, 9, 10


def main():
    adj = zoo.load(sys.argv[1])
    assert len(adj) == 11 and adj[NEW_YORK] == [CHICAGO, WASHINGTON]
    adj[NEW_YORK].remove(CHICAGO)
    adj[CHICAGO].remove(NEW_YORK)
    out = {}
    for triggered in (False, True):
        for rule in ("none", "split", "poison"):
            runs = [rip_async.simulate(adj, (WASHINGTON, NEW_YORK), rule, seed, horizon=1500.0, triggered=triggered,
                                       watch=NEW_YORK)
                    for seed in range(500)]
            assert all(r["correct"] for r in runs)
            t = sorted(r["last_change"] for r in runs)
            out[f"{'triggered' if triggered else 'periodic'}/{rule}"] = {
                "runs": len(runs),
                # a router took up a route that no longer existed, at least once
                "believed_old": sum(r["bogus_adoptions"] > 0 for r in runs),
                # ... and the numbers climbed all the way
                "climbed_to_15": sum(r["max_metric_seen"] == 15 for r in runs),
                "looped": sum(r["looped"] for r in runs),
                "settle_s": {"median": round(statistics.median(t), 3), "p10": round(t[50], 3),
                             "p90": round(t[449], 3), "max": round(t[-1], 3)},
            }
    text = json.dumps(out, indent=1)
    print(text)
    if len(sys.argv) > 2:
        open(sys.argv[2], "w").write(text + "\n")


if __name__ == "__main__":
    main()

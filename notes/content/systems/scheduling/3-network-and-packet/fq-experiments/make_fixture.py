"""Writes the DrrRounds figure's test fixture from fq.py, an implementation
independent of the figure's TypeScript model.

python3 -I make_fixture.py ../../../../../quartz-site/plugins/mdx/test/drr-rounds.fixture.json
"""
import json, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import fq

PRESETS = {
    "abc": ([[1000] * 3, [600] * 3, [100] * 10], 500),
    "abc-small": ([[1000] * 3, [600] * 3, [100] * 10], 100),
    "trace": ([[1514] * 8, [1484, 345, 280, 99, 60, 440, 1484, 100],
               [242, 566, 566, 566, 566, 566, 566, 566], [377] + [54] * 7], 1514),
}


def case(flows, Q):
    pk = [(0.0, L, f) for f in range(len(flows)) for L in flows[f]]
    gdep, _, _ = fq.gps(pk, 1.0)
    wdep, _ = fq.wfq(pk, 1.0)
    ddep, info = fq.drr(pk, 1.0, Q)
    rounds = fq.drr_rounds(flows, Q)
    return {"flows": flows, "quantum": Q, "gps": gdep, "wfq": wdep, "drr": ddep,
            "visits": sum(len(r) for r in rounds),
            "deficits": [[d for _, _, d in r] for r in rounds]}


def main(out):
    rng = random.Random(7)
    cases = {k: case(*v) for k, v in PRESETS.items()}
    rand = []
    for _ in range(40):
        n = rng.randint(1, 5)
        flows = [[rng.randint(40, 1514) for _ in range(rng.randint(1, 10))] for _ in range(n)]
        rand.append(case(flows, rng.choice([50, 200, 500, 1000, 1514, 3000])))
    json.dump({"presets": cases, "random": rand}, open(out, "w"))


if __name__ == "__main__":
    main(sys.argv[1])

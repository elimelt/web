"""Writes the fixture the figure's test compares against: sim.py's schedules
for real trace prefixes under every policy, which the TypeScript port in
quartz-site/plugins/mdx/src/components/llm-batch-timeline/model.ts must
reproduce. Run from notes/ after measure.py (it reuses its downloads):

    python3 content/systems/scheduling/5-ml-and-serving/request-scheduling-for-llm-serving/fixture.py
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import measure as m  # noqa: E402
import sim  # noqa: E402

OUT = Path("quartz-site/plugins/mdx/test/llm-batch-timeline.fixture.json")


def case(name, reqs, max_seqs, keys=None):
    sim.MAX_SEQS = max_seqs
    res = {}
    for policy in sim.POLICIES:
        for chunk in ((512, 2048) if policy == "chunked" else (512,)):
            recs, gaps, busy = sim.simulate(reqs, policy, m.COST, chunk=chunk, keys=keys if policy == "sjf" else None)
            res[f"{policy}-{chunk}" if policy == "chunked" else policy] = dict(
                first=[r[1] for r in recs], finish=[r[2] for r in recs], gaps=len(gaps), max_gap=max(gaps), busy=busy)
    sim.MAX_SEQS = 64
    return dict(name=name, max_seqs=max_seqs, requests=[list(r) for r in reqs], keys=keys, results=res)


conv = m.scale(m.WINDOWS["conv"][0], 3.0)[:200]
code = m.scale(m.WINDOWS["code"][1], 1.0)[:150]
a0 = m.WINDOWS["conv"][0][36][0]
figure = [(round(a - a0, 6), p, o) for a, p, o in m.WINDOWS["conv"][0][36:46]]
cases = [
    case("conv-3.0", conv, 64, keys=m.predictions(conv, 1.0, 7)),
    case("code-1.0", code, 64),
    case("figure", figure, 64),
    case("figure-4", figure, 4),
]
OUT.write_text(json.dumps(dict(cost_model=dict(prefill_ms=m.PF, decode_ms=m.DEC), cases=cases)) + "\n")
print(OUT, OUT.stat().st_size)

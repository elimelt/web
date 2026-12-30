"""Eight consecutive choices from a recording, as the page's first figure
shows them. Times in ms; virtual times relative to V at the first choice. "end"
is how the turn ended: the task slept, a sleeper woke, the request was used up,
or none of these, when a process outside the recording took the CPU.

  python3 export_picks.py > picks.json
"""
import json
import os

from replay import check, records, replay

HERE = os.path.dirname(os.path.abspath(__file__))
LOG = os.path.join(HERE, "logs/three-slices-cpu3.jsonl.gz")
SPEC = {"build": (8, 1024), "encode": (2.1, 1024), "editor": (0.5, 1024)}
FIRST, N = 61, 8

def end(d, after, asleep):
    task = next(t for t in d["queue"] if t["name"] == d["run"])
    if asleep:
        return "slept"
    if after["woke"]:
        return "woke"
    return "used" if task["v"] + after["used"] >= task["deadline"] else "cut"


if __name__ == "__main__":
    D = list(replay(LOG, SPEC))
    _, sure, miss = check(LOG, SPEC)
    clear = {d["at"] for d in sure} - {d["at"] for d in miss}
    part = D[FIRST:FIRST + N + 1]
    zero = part[0]["V"]
    ms = lambda x: round((x - zero) / 1e6, 3)
    state = {r["at"]: r["tasks"] for r in records(LOG)}
    out = []
    for d, after in zip(part, part[1:]):
        assert d["at"] in clear and d["run"] == d["rule"]
        out.append(dict(V=ms(d["V"]), run=d["run"], woke=bool(d["woke"]),
                        ran=round(after["used"] / 1e6, 3),
                        end=end(d, after, state[after["at"]][d["run"]]["asleep"]),
                        tasks={t["name"]: [ms(t["v"]), ms(t["deadline"])]
                               for t in d["queue"]}))
    print(json.dumps(out, indent=1))

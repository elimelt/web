"""Counts the rows of `edges` that three of the timed queries in ../bench.py visit. Times nothing.

The three have their order of evaluation fixed, and ../results holds the same
plan for each in every run, so what they visit follows from the data alone:

  PINNED   SEARCH edges_heads for each place in A, twice (its places, then the
           people born there), and the same for B
  MIXED    the search of A as above, then SEARCH edges_tails for each person
           born in A and for every place on the way up from their home
  FORWARD  SCAN edges, then SEARCH edges_tails for every place on the way up
           from each person's birthplace and home

An index search visits every row whose key matches, whatever its label.
`python3 rows.py` prints the table for the generated data of both sweeps;
--check compares the counts, on small data, with counts taken by SQLite.
"""

import json
import statistics as st
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.dont_write_bytecode = True
import bench  # noqa: E402

SWEEP = [(8, 1000), (8, 10_000), (8, 100_000), (8, 1_000_000), (4, 10_000), (12, 10_000), (16, 10_000)]


def ends(parent, level):
    """The query's two places: the first country of continent 0, and continent 1."""
    return next(v for v in range(len(parent)) if level[v] == 1 and parent[v] == 0), 1


def visited(fanout, people, seed):
    parent, level, born, lives = bench.generate(fanout, people, seed)
    a, b = ends(parent, level)

    def inside(root):
        found = [False] * len(parent)
        for v, p in enumerate(parent):  # parents come before their children
            found[v] = v == root or (p >= 0 and found[p])
        return found

    def keyed(under):
        """Rows of edges whose head is one of these places: places within, births, homes."""
        return [sum(1 for p in parent if p >= 0 and under[p]), sum(under[x] for x in born), sum(under[x] for x in lives)]

    in_a = inside(a)
    ka, kb = keyed(in_a), keyed(inside(b))
    climb = sum(level[home] for x, home in zip(born, lives) if in_a[x])
    return {
        "PINNED": 2 * sum(ka) + 2 * sum(kb),
        "MIXED": 2 * sum(ka) + 2 * ka[1] + climb,
        "FORWARD": sum(p >= 0 for p in parent) + 2 * people + sum(level[x] for x in born) + sum(level[x] for x in lives),
        # The first two if the index held (head, label): only rows with the right label.
        "PINNED, label in index": ka[0] + ka[1] + kb[0] + kb[2],
        "MIXED, label in index": ka[0] + ka[1] + 2 * ka[1] + climb,
    }


def by_sqlite(fanout, people, seed):
    """The same three counts, by queries that return one row for each row visited."""
    data = bench.generate(fanout, people, seed)
    db = bench.build(*data)
    a, b = ends(*data[:2])
    down = "WITH RECURSIVE t(id) AS (VALUES (?) UNION SELECT tail_vertex FROM edges JOIN t ON head_vertex = id WHERE label = 'within') "
    n = lambda sql, *x: db.execute(sql, x).fetchone()[0]
    keyed = lambda root: n(down + "SELECT count(*) FROM edges WHERE head_vertex IN t", root)
    up = ("WITH RECURSIVE t(id) AS (VALUES (?) UNION SELECT tail_vertex FROM edges JOIN t ON head_vertex = id WHERE label = 'within'), "
          "up(person, loc) AS (SELECT p.tail_vertex, h.head_vertex FROM edges p JOIN edges h ON h.tail_vertex = p.tail_vertex AND h.label = 'lives_in' "
          "WHERE p.label = 'born_in' AND p.head_vertex IN t UNION ALL SELECT person, head_vertex FROM up JOIN edges ON tail_vertex = loc) ")
    steps = n(up + "SELECT (SELECT count(*) FROM up JOIN edges ON tail_vertex = loc)", a)
    own = n(down + "SELECT count(*) FROM edges WHERE tail_vertex IN (SELECT tail_vertex FROM edges WHERE label = 'born_in' AND head_vertex IN t)", a)
    every = n("WITH RECURSIVE up(loc) AS (SELECT head_vertex FROM edges WHERE label <> 'within' UNION ALL SELECT head_vertex FROM up JOIN edges ON tail_vertex = loc) "
              "SELECT count(*) FROM up JOIN edges ON tail_vertex = loc")
    return {"PINNED": 2 * keyed(a) + 2 * keyed(b), "MIXED": 2 * keyed(a) + own + steps, "FORWARD": n("SELECT count(*) FROM edges") + every}


def check():
    for f, p, s in [(2, 0, 1), (2, 50, 1), (3, 400, 2), (4, 3000, 3), (8, 1000, 1)]:
        mine = visited(f, p, s)
        for k, v in by_sqlite(f, p, s).items():
            assert mine[k] == v, (f, p, s, k, mine[k], v)
    same = lambda t: " ".join(t.split())
    for name in ("PINNED", "MIXED"):
        file = {"PINNED": "timed_down_down.sql", "MIXED": "timed_down_up.sql"}[name]
        text = "\n".join((HERE / file).read_text().splitlines()[1:])
        assert same(text) == same(getattr(bench, name)), f"{file} is not the timed query"
    plans = {}
    for f in ("sweep_people.jsonl", "sweep_fanout.jsonl"):
        for line in open(HERE.parent / "results" / f):
            for m, plan in json.loads(line)["plans"].items():
                plans.setdefault(m, set()).add(tuple(plan))
    assert all(len(plans[m]) == 1 for m in ("cte_pinned", "cte_mixed", "cte_forward")), "a plan changed between runs"
    return True


if __name__ == "__main__":
    if "--check" in sys.argv:
        print(json.dumps(check()))
    else:
        for f, p in SWEEP:
            seeds = [visited(f, p, s) for s in (1, 2, 3)]
            print(f"fanout={f} people={p}: " + ", ".join(f"{k} {st.median(x[k] for x in seeds)}" for k in seeds[0]))

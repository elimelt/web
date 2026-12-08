"""Variable-length path queries in SQLite: recursive CTE, navigational traversal
and a denormalized document model, on generated location hierarchies.

The workload follows Kleppmann's example (DDIA, chapter 2): find the people born
within one location and living within another, where locations nest in a tree
(continent > country > region > district > city). Each process builds one
in-memory database for one (fanout, people, seed) and times every method.

    python3 bench.py --fanout 8 --people 10000 --seed 1 --reps 7 > out.json

Output: one JSON object with sizes, timings (seconds, every repetition) and the
query plans SQLite chose.
"""

import argparse
import json
import platform
import random
import sqlite3
import sys
import time

ROOTS = 5
DEPTH = 4  # levels below a root; leaves are at level 4


def generate(fanout, people, seed):
    """Location tree (parent array, level array) and people's leaf locations."""
    rng = random.Random(seed)
    parent, level = [], []
    frontier = []
    for _ in range(ROOTS):
        parent.append(-1)
        level.append(0)
        frontier.append(len(parent) - 1)
    for lv in range(1, DEPTH + 1):
        nxt = []
        for p in frontier:
            for _ in range(fanout):
                parent.append(p)
                level.append(lv)
                nxt.append(len(parent) - 1)
        frontier = nxt
    leaves = frontier
    born = [rng.choice(leaves) for _ in range(people)]
    lives = [rng.choice(leaves) for _ in range(people)]
    return parent, level, born, lives


def ancestors(parent, v):
    out = []
    while v >= 0:
        out.append(v)
        v = parent[v]
    return out


def build(parent, level, born, lives):
    conn = sqlite3.connect(":memory:")
    conn.execute("PRAGMA journal_mode=OFF")
    conn.executescript(
        """
        CREATE TABLE vertices (vertex_id INTEGER PRIMARY KEY, label TEXT, name TEXT);
        CREATE TABLE edges (edge_id INTEGER PRIMARY KEY, tail_vertex INTEGER,
                            head_vertex INTEGER, label TEXT);
        CREATE TABLE people_docs (person_id INTEGER PRIMARY KEY, doc TEXT);
        """
    )
    L = len(parent)
    name = lambda v: f"loc{v}"
    conn.executemany(
        "INSERT INTO vertices VALUES (?, 'location', ?)", ((v, name(v)) for v in range(L))
    )
    P = len(born)
    conn.executemany(
        "INSERT INTO vertices VALUES (?, 'person', ?)", ((L + i, f"person{i}") for i in range(P))
    )
    rows = [(v, parent[v], "within") for v in range(L) if parent[v] >= 0]
    rows += [(L + i, born[i], "born_in") for i in range(P)]
    rows += [(L + i, lives[i], "lives_in") for i in range(P)]
    conn.executemany(
        "INSERT INTO edges (tail_vertex, head_vertex, label) VALUES (?, ?, ?)", rows
    )
    docs = (
        (
            L + i,
            json.dumps(
                {
                    "name": f"person{i}",
                    "born_in": [name(a) for a in ancestors(parent, born[i])],
                    "lives_in": [name(a) for a in ancestors(parent, lives[i])],
                },
                separators=(",", ":"),
            ),
        )
        for i in range(P)
    )
    conn.executemany("INSERT INTO people_docs VALUES (?, ?)", docs)
    conn.executescript(
        """
        CREATE INDEX vertices_name ON vertices (name);
        CREATE INDEX edges_tails ON edges (tail_vertex);
        CREATE INDEX edges_heads ON edges (head_vertex);
        ANALYZE;
        """
    )
    conn.commit()
    return conn


# The book's query (DDIA Example 2-5), with a plain name column in place of
# properties->>'name'.
BACKWARD = """
WITH RECURSIVE
  in_a(vertex_id) AS (
      SELECT vertex_id FROM vertices WHERE name = :a
    UNION
      SELECT e.tail_vertex FROM edges e
      JOIN in_a ON e.head_vertex = in_a.vertex_id WHERE e.label = 'within'),
  in_b(vertex_id) AS (
      SELECT vertex_id FROM vertices WHERE name = :b
    UNION
      SELECT e.tail_vertex FROM edges e
      JOIN in_b ON e.head_vertex = in_b.vertex_id WHERE e.label = 'within'),
  born_in_a(vertex_id) AS (
      SELECT e.tail_vertex FROM edges e
      JOIN in_a ON e.head_vertex = in_a.vertex_id WHERE e.label = 'born_in'),
  lives_in_b(vertex_id) AS (
      SELECT e.tail_vertex FROM edges e
      JOIN in_b ON e.head_vertex = in_b.vertex_id WHERE e.label = 'lives_in')
SELECT v.vertex_id FROM vertices v
JOIN born_in_a ON v.vertex_id = born_in_a.vertex_id
JOIN lives_in_b ON v.vertex_id = lives_in_b.vertex_id
"""

# The same query with the evaluation order pinned: each CTE is materialized on
# its own and CROSS JOIN makes SQLite loop over the CTE's rows and look edges up
# in edges_heads, so the plan is a traversal from the two target locations
# whatever the table statistics say.
PINNED = """
WITH RECURSIVE
  in_a(vertex_id) AS MATERIALIZED (
      SELECT vertex_id FROM vertices WHERE name = :a
    UNION
      SELECT e.tail_vertex FROM in_a CROSS JOIN edges e
      ON e.head_vertex = in_a.vertex_id WHERE e.label = 'within'),
  in_b(vertex_id) AS MATERIALIZED (
      SELECT vertex_id FROM vertices WHERE name = :b
    UNION
      SELECT e.tail_vertex FROM in_b CROSS JOIN edges e
      ON e.head_vertex = in_b.vertex_id WHERE e.label = 'within'),
  born_in_a(vertex_id) AS MATERIALIZED (
      SELECT e.tail_vertex FROM in_a CROSS JOIN edges e
      ON e.head_vertex = in_a.vertex_id WHERE e.label = 'born_in'),
  lives_in_b(vertex_id) AS MATERIALIZED (
      SELECT e.tail_vertex FROM in_b CROSS JOIN edges e
      ON e.head_vertex = in_b.vertex_id WHERE e.label = 'lives_in')
SELECT vertex_id FROM born_in_a INTERSECT SELECT vertex_id FROM lives_in_b
"""

# Start from the more selective end: walk down from country A to the people
# born there, then walk up from each of them along their lives_in edge.
MIXED = """
WITH RECURSIVE
  in_a(vertex_id) AS MATERIALIZED (
      SELECT vertex_id FROM vertices WHERE name = :a
    UNION
      SELECT e.tail_vertex FROM in_a CROSS JOIN edges e
      ON e.head_vertex = in_a.vertex_id WHERE e.label = 'within'),
  born_in_a(person) AS MATERIALIZED (
      SELECT e.tail_vertex FROM in_a CROSS JOIN edges e
      ON e.head_vertex = in_a.vertex_id WHERE e.label = 'born_in'),
  up(person, loc) AS (
      SELECT b.person, e.head_vertex FROM born_in_a b CROSS JOIN edges e
      ON e.tail_vertex = b.person WHERE e.label = 'lives_in'
    UNION ALL
      SELECT up.person, e.head_vertex FROM up CROSS JOIN edges e
      ON e.tail_vertex = up.loc WHERE e.label = 'within')
SELECT person FROM up WHERE loc = :b_id
"""

# Start from every person and walk up the tree: the same declarative question,
# evaluated in the other direction.
FORWARD = """
WITH RECURSIVE up(person, loc, kind) AS (
    SELECT tail_vertex, head_vertex, label FROM edges
    WHERE label IN ('born_in', 'lives_in')
  UNION ALL
    SELECT up.person, e.head_vertex, up.kind FROM up
    JOIN edges e ON e.tail_vertex = up.loc WHERE e.label = 'within'
)
SELECT person FROM up
GROUP BY person
HAVING max(kind = 'born_in' AND loc = :a_id) AND max(kind = 'lives_in' AND loc = :b_id)
"""

DOCUMENT = """
SELECT person_id FROM people_docs
WHERE EXISTS (SELECT 1 FROM json_each(doc, '$.born_in') WHERE value = :a)
  AND EXISTS (SELECT 1 FROM json_each(doc, '$.lives_in') WHERE value = :b)
"""

SUBTREE_COUNT = """
WITH RECURSIVE t(vertex_id, depth) AS (
    SELECT vertex_id, 0 FROM vertices WHERE name = :a
  UNION
    SELECT e.tail_vertex, t.depth + 1 FROM edges e
    JOIN t ON e.head_vertex = t.vertex_id WHERE e.label = 'within')
SELECT depth, count(*) FROM t GROUP BY depth ORDER BY depth
"""


def navigational(conn, a, b):
    """Application-side traversal: one indexed lookup per visited vertex."""
    q_children = "SELECT tail_vertex FROM edges WHERE head_vertex = ? AND label = 'within'"
    q_people = "SELECT tail_vertex FROM edges WHERE head_vertex = ? AND label = ?"
    q_id = "SELECT vertex_id FROM vertices WHERE name = ?"

    def subtree(root):
        seen = [root]
        frontier = [root]
        lookups = 0
        while frontier:
            nxt = []
            for v in frontier:
                lookups += 1
                for (t,) in conn.execute(q_children, (v,)):
                    nxt.append(t)
            seen.extend(nxt)
            frontier = nxt
        return seen, lookups

    ra = conn.execute(q_id, (a,)).fetchone()[0]
    rb = conn.execute(q_id, (b,)).fetchone()[0]
    sa, la = subtree(ra)
    sb, lb = subtree(rb)
    born = set()
    for v in sa:
        born.update(t for (t,) in conn.execute(q_people, (v, "born_in")))
    lives = set()
    for v in sb:
        lives.update(t for (t,) in conn.execute(q_people, (v, "lives_in")))
    return born & lives, la + lb + len(sa) + len(sb) + 2


def timed(fn, reps):
    out = []
    result = None
    fn()  # warm-up, discarded
    for _ in range(reps):
        t0 = time.perf_counter()
        result = fn()
        out.append(time.perf_counter() - t0)
    return out, result


def plan(conn, sql, params):
    return [r[3] for r in conn.execute("EXPLAIN QUERY PLAN " + sql, params)]


def move_state(conn, parent, level, born, lives, reps):
    """Re-parent one level-2 location (a 'region') under another country.

    Relational/graph encoding: one edge row changes. Document encoding: every
    person whose born_in or lives_in list contains the region is rewritten.
    Each repetition runs inside a savepoint that is rolled back.
    """
    L = len(parent)
    region = next(v for v in range(L) if level[v] == 2)
    old_country = parent[region]
    new_country = next(v for v in range(L) if level[v] == 1 and v != old_country)
    region_name = f"loc{region}"
    new_chain = [f"loc{x}" for x in ancestors(parent, new_country)]

    def rel():
        conn.execute("SAVEPOINT s")
        cur = conn.execute(
            "UPDATE edges SET head_vertex = ? WHERE tail_vertex = ? AND label = 'within'",
            (new_country, region),
        )
        n = cur.rowcount
        conn.execute("ROLLBACK TO s")
        conn.execute("RELEASE s")
        return n

    def doc():
        conn.execute("SAVEPOINT s")
        rows = conn.execute(
            "SELECT person_id, doc FROM people_docs WHERE EXISTS (SELECT 1 FROM json_each(doc, '$.born_in') WHERE value = ?)"
            " OR EXISTS (SELECT 1 FROM json_each(doc, '$.lives_in') WHERE value = ?)",
            (region_name, region_name),
        ).fetchall()
        upd = []
        for pid, text in rows:
            d = json.loads(text)
            for key in ("born_in", "lives_in"):
                chain = d[key]
                if region_name in chain:
                    k = chain.index(region_name)
                    d[key] = chain[: k + 1] + new_chain
            upd.append((json.dumps(d, separators=(",", ":")), pid))
        conn.executemany("UPDATE people_docs SET doc = ? WHERE person_id = ?", upd)
        conn.execute("ROLLBACK TO s")
        conn.execute("RELEASE s")
        return len(upd)

    t_rel, n_rel = timed(rel, reps)
    t_doc, n_doc = timed(doc, reps)
    return {
        "region": region,
        "edge_rows_updated": n_rel,
        "documents_rewritten": n_doc,
        "relational_s": t_rel,
        "document_s": t_doc,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fanout", type=int, required=True)
    ap.add_argument("--people", type=int, required=True)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--reps", type=int, default=7)
    ap.add_argument("--skip", default="", help="comma-separated methods to skip")
    args = ap.parse_args()
    skip = set(filter(None, args.skip.split(",")))

    t0 = time.perf_counter()
    parent, level, born, lives = generate(args.fanout, args.people, args.seed)
    conn = build(parent, level, born, lives)
    build_s = time.perf_counter() - t0

    # Query: born within country A (first level-1 child of root 0) and living
    # within continent B (root 1), like "born in the United States, lives in Europe".
    a_id = next(v for v in range(len(parent)) if level[v] == 1 and parent[v] == 0)
    b_id = 1
    a, b = f"loc{a_id}", f"loc{b_id}"

    # Ground truth in Python from the parent array.
    def within(v, r):
        while v >= 0:
            if v == r:
                return True
            v = parent[v]
        return False

    L = len(parent)
    truth = {L + i for i in range(len(born)) if within(born[i], a_id) and within(lives[i], b_id)}

    res = {
        "fanout": args.fanout,
        "people": args.people,
        "seed": args.seed,
        "locations": L,
        "edges": conn.execute("SELECT count(*) FROM edges").fetchone()[0],
        "matches": len(truth),
        "subtree_a_by_depth": conn.execute(SUBTREE_COUNT, {"a": a}).fetchall(),
        "subtree_b_by_depth": conn.execute(SUBTREE_COUNT, {"a": b}).fetchall(),
        "build_s": build_s,
        "python": platform.python_version(),
        "sqlite": sqlite3.sqlite_version,
        "times_s": {},
        "plans": {},
    }

    methods = {
        "cte_backward": (BACKWARD, {"a": a, "b": b}),
        "cte_pinned": (PINNED, {"a": a, "b": b}),
        "cte_mixed": (MIXED, {"a": a, "b_id": b_id}),
        "cte_forward": (FORWARD, {"a_id": a_id, "b_id": b_id}),
        "document": (DOCUMENT, {"a": a, "b": b}),
    }
    for m, (sql, params) in methods.items():
        if m in skip:
            continue
        res["plans"][m] = plan(conn, sql, params)
        ts, out = timed(lambda: {r[0] for r in conn.execute(sql, params)}, args.reps)
        assert out == truth, (m, len(out), len(truth))
        res["times_s"][m] = ts

    if "navigational" not in skip:
        ts, (out, lookups) = timed(lambda: navigational(conn, a, b), args.reps)
        assert out == truth, ("navigational", len(out), len(truth))
        res["times_s"]["navigational"] = ts
        res["navigational_statements"] = lookups

    if "move" not in skip:
        res["move"] = move_state(conn, parent, level, born, lives, args.reps)

    json.dump(res, sys.stdout)
    sys.stdout.write("\n")


if __name__ == "__main__":
    main()

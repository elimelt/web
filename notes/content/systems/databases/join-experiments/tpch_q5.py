"""Statistics and true join sizes for TPC-H Q5 at scale factor 0.01.

Used by the JoinOrderDp figure in query-planning-and-joins.mdx. The tables
come from tpch_gen.py (the TPC-H column distributions with this repository's
own random stream; dbgen was not available). For every connected subset of
Q5's six relations, after Q5's filters (r_name = 'ASIA', o_orderdate in
1994), the join size is counted twice, by SQLite COUNT(*) queries and by
pandas merges, and the two must agree.

Run (about 20 seconds):  python3 tpch_q5.py > tpch_q5.json
"""
import itertools, json, sqlite3, sys

import pandas as pd

from tpch_gen import generate

D1994, D1995 = 731, 1096   # 1994-01-01 and 1995-01-01, days since 1992-01-01

RELS = [  # key, table, filter (SQL, on alias x), columns
    ("R", "region", "x.r_name = 'ASIA'"),
    ("N", "nation", None),
    ("C", "customer", None),
    ("S", "supplier", None),
    ("O", "orders", f"x.o_orderdate >= {D1994} AND x.o_orderdate < {D1995}"),
    ("L", "lineitem", None),
]
# Q5's join predicates; the three nation keys form one equivalence class, so
# C-N (implied by c_nationkey = s_nationkey = n_nationkey) is an edge too.
EDGES = [
    ("C", "c_custkey", "O", "o_custkey"),
    ("O", "o_orderkey", "L", "l_orderkey"),
    ("L", "l_suppkey", "S", "s_suppkey"),
    ("C", "c_nationkey", "S", "s_nationkey"),
    ("S", "s_nationkey", "N", "n_nationkey"),
    ("C", "c_nationkey", "N", "n_nationkey"),
    ("N", "n_regionkey", "R", "r_regionkey"),
]
KEYS = [k for k, _, _ in RELS]


def connected(sub):
    sub = set(sub)
    seen, stack = set(), [next(iter(sub))]
    while stack:
        v = stack.pop()
        if v in seen:
            continue
        seen.add(v)
        for a, _, b, _ in EDGES:
            if a == v and b in sub:
                stack.append(b)
            if b == v and a in sub:
                stack.append(a)
    return seen == sub


def main():
    t = generate()
    db = sqlite3.connect(":memory:")
    frames = {}
    for name, cols in t.items():
        df = pd.DataFrame(cols)
        frames[name] = df
        df.to_sql(name, db, index=False)
    table = {k: tb for k, tb, _ in RELS}
    filt = {k: f for k, _, f in RELS}

    def sql_count(sub):
        froms = ", ".join(f"{table[k]} AS {k}" for k in sub)
        conds = [filt[k].replace("x.", f"{k}.") for k in sub if filt[k]]
        conds += [f"{a}.{ca} = {b}.{cb}" for a, ca, b, cb in EDGES if a in sub and b in sub]
        q = f"SELECT COUNT(*) FROM {froms}" + (" WHERE " + " AND ".join(conds) if conds else "")
        return db.execute(q).fetchone()[0]

    def filtered(k):
        df = frames[table[k]]
        if k == "R":
            return df[df.r_name == "ASIA"]
        if k == "O":
            return df[(df.o_orderdate >= D1994) & (df.o_orderdate < D1995)]
        return df

    def pandas_count(sub):
        order = [sub[0]]
        rest = list(sub[1:])
        acc = filtered(sub[0])
        while rest:
            for k in rest:
                on = [(ca, cb) if a in order else (cb, ca)
                      for a, ca, b, cb in EDGES
                      if (a in order and b == k) or (b in order and a == k)]
                if on:
                    break
            rest.remove(k)
            left = [x for x, _ in on]
            right = [y for _, y in on]
            acc = acc.merge(filtered(k), left_on=left, right_on=right)
            order.append(k)
        return len(acc)

    true = {}
    for n in range(1, 7):
        for sub in itertools.combinations(KEYS, n):
            if not connected(sub):
                continue
            a, b = sql_count(sub), pandas_count(list(sub))
            assert a == b, (sub, a, b)
            true["".join(sub)] = a
    stats = {
        "rows": {k: len(frames[table[k]]) for k in KEYS},
        "distinct": {f"{a}.{ca}": int(frames[table[a]][ca].nunique()) for a, ca, _, _ in EDGES}
        | {f"{b}.{cb}": int(frames[table[b]][cb].nunique()) for _, _, b, cb in EDGES},
        "r_name_distinct": int(frames["region"].r_name.nunique()),
        "o_orderdate_min": int(frames["orders"].o_orderdate.min()),
        "o_orderdate_max": int(frames["orders"].o_orderdate.max()),
        "range": [D1994, D1995],
    }
    out = {"source": "tpch_gen.py (TPC-H 3.0.1 column distributions, SF 0.01, seed %d)" % 20261222,
           "relations": [{"key": k, "table": tb, "filter": f} for k, tb, f in RELS],
           "edges": [list(e) for e in EDGES], "stats": stats, "true": true}
    json.dump(out, sys.stdout, indent=1)
    print(file=sys.stdout)


if __name__ == "__main__":
    main()

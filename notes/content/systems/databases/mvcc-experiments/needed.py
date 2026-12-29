"""Of the dead versions that one idle snapshot holds back, how many can any open snapshot still see?

Repeats the updates of bloat.py by count (217,072 of them on 10,000 rows, not timed) while a repeatable read
transaction sits idle, then asks visible() and removable() about every version in the file. Also keeps the versions of
one row, for the note's figure.  Run:  python3 needed.py > needed.json
"""
import json
import random
import sys

from common import connect, ensure_db
from pages import fates, snapshot, versions
from visible import removable, visible

DB, ROWS, UPDATES = "needed", 10_000, 217_072


def main():
    ensure_db(DB)
    c = connect(DB)
    c.execute("create extension if not exists pageinspect")
    c.execute("drop table if exists accounts")
    c.execute("create table accounts (id int primary key, balance bigint not null, filler text not null) with (autovacuum_enabled = off)")
    c.execute("insert into accounts select g, 0, repeat('x', 80) from generate_series(1, %s) g", (ROWS,))
    c.execute("vacuum (analyze) accounts")
    idle = connect(DB, autocommit=False)
    idle.execute("set transaction isolation level repeatable read")
    idle.execute("select balance from accounts where id = 1")
    rng = random.Random(1)
    with c.pipeline() as p:
        for _ in range(UPDATES):
            c.execute("update accounts set balance = balance + 1 where id = %s", (rng.randint(1, ROWS),))
            p.sync()  # so that each update is a transaction of its own
    page = versions(c, "accounts")
    fate = fates(c, {x for _, v, _ in page for x in v if x})
    old, new = snapshot(idle), snapshot(c)
    dead = [(v, a) for _, v, a in page if v.xmax and fate[v.xmax] == "committed"]
    held = [(v, a) for v, a in dead if not removable(v, old.xmin, fate)]
    out = dict(
        server=c.execute("show server_version").fetchone()[0], rows=ROWS, updates=UPDATES, versions=len(page), dead=len(dead), held=len(held),
        seen_by_idle=sum(visible(v, old, fate) for v, _ in held),
        seen_by_new=sum(visible(v, new, fate) for v, _ in held),
        seen_by_neither=sum(not visible(v, old, fate) and not visible(v, new, fate) for v, _ in held),
        heap_bytes=c.execute("select pg_relation_size('accounts')").fetchone()[0],
    )
    rows = {}
    for _, v, attrs in page:
        rows.setdefault(int.from_bytes(attrs[0], "little"), []).append(v)
    row = min((r for r, vs in rows.items() if len(vs) == 23))  # 22 updates, about the mean
    first = old.xmax
    out["row"] = dict(id=row, updates_at=[v.xmin - first for v in sorted(rows[row])][1:], now=new.xmax - first)
    json.dump(out, sys.stdout)


if __name__ == "__main__":
    main()

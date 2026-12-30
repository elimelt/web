"""Checks visible.py against a PostgreSQL server on random histories.

Up to four sessions insert, update, delete, commit and roll back at random, at read committed or repeatable read. Now and
then every session is asked which versions it sees (by ctid), and visible() is asked the same from the ids stored in the
table's file. At the end of each history VACUUM runs with the sessions still open, and removable() has to name exactly
the versions that disappear.  Run:  python3 test_visible.py > test_visible.txt
"""
import random

import psycopg

from common import connect, ensure_db
from pages import fates, own_id, snapshot, versions
from visible import removable, visible

DB = "visible"
HISTORIES = 400


def horizon(conn):
    """The oldest id any open transaction in this database still needs, as ComputeXidHorizons finds it."""
    held = conn.execute("""select min(least(coalesce(backend_xmin::text::int, 2147483647), coalesce(backend_xid::text::int, 2147483647)))
        from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()""").fetchone()[0]
    ahead = snapshot(conn).xmax
    return min(held or ahead, ahead)


def main():
    ensure_db(DB)
    admin = connect(DB)
    admin.execute("create extension if not exists pageinspect")
    asked = seen = vacuumed = gone = 0
    for seed in range(HISTORIES):
        rng = random.Random(seed)
        admin.execute("drop table if exists t")
        admin.execute("create table t (id int, v int) with (autovacuum_enabled = off)")
        admin.execute("insert into t select g, 0 from generate_series(1, 4) g")
        open_, serial = [], 0
        for _ in range(rng.randint(10, 40)):
            if len(open_) < 4 and rng.random() < 0.3:
                s = connect(DB, autocommit=False)
                s.execute("set transaction isolation level " + rng.choice(["repeatable read", "repeatable read", "read committed"]))
                s.execute("set local lock_timeout = '1ms'")
                s.execute("select 1")
                open_.append(s)
            s = rng.choice([admin, *open_])
            serial += 1
            op = rng.choice(["insert into t values (%s, %s)", "delete from t where id = %s and v < %s"] + ["update t set v = %s + 0 * %s where id = {}".format(rng.randint(1, 6))] * 5)
            try:
                if s is admin:
                    with admin.transaction():
                        admin.execute("set local lock_timeout = '1ms'")
                        admin.execute(op, (rng.randint(1, 6), serial))
                else:
                    s.execute(op, (rng.randint(1, 6), serial))
            except psycopg.Error:  # locked, or changed since the snapshot: this transaction is over
                if s is not admin:
                    s.rollback()
                    s.close()
                    open_.remove(s)
            if open_ and rng.random() < 0.2:
                s = open_.pop(rng.randrange(len(open_)))
                rng.choice([s.commit, s.rollback])()
                s.close()
            if rng.random() < 0.3:
                page = versions(admin, "t")
                fate = fates(admin, {x for _, v, _ in page for x in v if x})
                for s in [admin, *open_]:
                    server = {r[0] for r in s.execute("select ctid::text from t").fetchall()}
                    snap, me = snapshot(s), own_id(s)
                    ours = {ctid for ctid, v, _ in page if visible(v, snap, fate, me)}
                    assert ours == server, (seed, snap, me, page, ours ^ server)
                    asked += len(page)
                    seen += len(server)
        page = versions(admin, "t")
        fate = fates(admin, {x for _, v, _ in page for x in v if x})
        h = horizon(admin)
        keep = {ctid for ctid, v, _ in page if not removable(v, h, fate)}
        admin.execute("vacuum t")
        left = {ctid for ctid, _, _ in versions(admin, "t")} if admin.execute("select pg_relation_size('t')").fetchone()[0] else set()
        assert keep == left, (seed, h, page, keep ^ left)
        vacuumed += len(page)
        gone += len(page) - len(left)
        for s in open_:
            s.close()
    print(f"PostgreSQL {admin.execute('show server_version').fetchone()[0]}, {HISTORIES} random histories")
    print(f"visible():   {asked} answers, {seen} of them yes, no disagreement with SELECT")
    print(f"removable(): {vacuumed} versions, {gone} removed, no disagreement with VACUUM")


if __name__ == "__main__":
    main()

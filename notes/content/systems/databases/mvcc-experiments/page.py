"""Records the page in the note's first figure: three rows, eight versions, three open sessions.

Run on a fresh cluster, so that the transaction ids are short:  python3 page.py > page.json
"""
import json
import sys

from common import connect, ensure_db
from pages import fates, own_id, snapshot, versions

DB = "mvcc"


def text(b):
    return b[1:].decode()  # a short varlena: one length byte, then the characters


def main():
    ensure_db(DB)
    c = connect(DB)
    c.execute("create extension if not exists pageinspect")
    c.execute("drop table if exists account")
    c.execute("create table account (name text, balance int) with (autovacuum_enabled = off)")
    c.execute("insert into account values ('checking', 100), ('savings', 500)")
    c.execute("update account set balance = 80 where name = 'checking'")
    slow = connect(DB, autocommit=False)
    slow.execute("update account set balance = 450 where name = 'savings'")
    c.execute("insert into account values ('travel', 40)")
    sessions = {}

    def open_session(name):
        s = connect(DB, autocommit=False)
        s.execute("set transaction isolation level repeatable read")
        s.execute("select 1")
        sessions[name] = s
        return s

    open_session("A")
    c.execute("update account set balance = 30 where name = 'checking'")
    undone = connect(DB, autocommit=False)
    undone.execute("update account set balance = 0 where name = 'travel'")
    undone.rollback()
    open_session("B")
    slow.commit()
    open_session("C").execute("update account set balance = 25 where name = 'checking'")
    sessions["new"] = c

    page = versions(c, "account")
    out = dict(server=c.execute("show server_version").fetchone()[0], lines=[], sessions={})
    ids = {x for _, v, _ in page for x in v if x}
    out["fate"] = {str(k): v for k, v in fates(c, ids).items()}
    for ctid, v, (name, balance) in page:
        out["lines"].append(dict(lp=int(ctid[1:-1].split(",")[1]), name=text(name), balance=int.from_bytes(balance, "little"), xmin=v.xmin, xmax=v.xmax))
    for name, s in sessions.items():
        snap = snapshot(s)
        rows = s.execute("select ctid::text, name, balance from account order by name").fetchall()
        out["sessions"][name] = dict(snapshot=s.execute("select pg_current_snapshot()::text").fetchone()[0], me=own_id(s),
                                     returned=[dict(lp=int(r[0][1:-1].split(",")[1]), name=r[1], balance=r[2]) for r in rows])
    json.dump(out, sys.stdout, indent=1)


if __name__ == "__main__":
    main()

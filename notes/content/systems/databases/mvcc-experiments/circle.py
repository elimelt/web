"""A withdrawal, a deposit and a report in all 90 orders of their queries and commits, on a PostgreSQL server.

For each order: what the transactions saw at repeatable read, whether running them one at a time in some order would have
given the same, and which of them fails at serializable. The withdrawal takes 100 from checking, and 5 more if it saw less
than 150. The deposit adds 40 to savings. The report prints both balances.  Run:  python3 circle.py > circle.json
"""
import json
import sys
from itertools import permutations

import psycopg

from common import connect, ensure_db

DB = "mvcc"
READ = "select sum(balance)::int from account"


def orders():
    """W, D, R: the transaction's first query. w, d, r: its commit."""
    return sorted({"".join(p) for p in permutations("WwDdRr") if all(p.index(x) < p.index(x.lower()) for x in "WDR")})


def play(order, level):
    with connect(DB) as c:
        c.execute("drop table if exists account")
        c.execute("create table account (name text primary key, balance int not null)")
        c.execute("insert into account values ('checking', 60), ('savings', 60)")
    s, saw, failed = {}, {}, []
    for e in order:
        who = e.upper()
        if who in failed:
            continue
        try:
            if e == who:
                s[who] = connect(DB, autocommit=False)
                s[who].execute(f"set transaction isolation level {level}")
                s[who].execute("set local enable_seqscan = off")
                if who == "D":
                    s[who].execute("update account set balance = balance + 40 where name = 'savings'")
                else:
                    saw[who] = s[who].execute(READ).fetchone()[0]
            else:
                if who == "W":
                    s[who].execute("update account set balance = balance - %s where name = 'checking'", (100 if saw["W"] >= 150 else 105,))
                s[who].commit()
        except psycopg.errors.SerializationFailure:
            s[who].rollback()
            failed.append(who)
    for x in s.values():
        x.close()
    with connect(DB) as c:
        left = [r[0] for r in c.execute("select balance from account order by name").fetchall()]
    return dict(saw=saw, left=left, failed="".join(failed))


def main():
    ensure_db(DB)
    alone = {"".join(p): play("".join(x + x.lower() for x in p), "repeatable read") for p in permutations("WDR")}
    out = []
    for order in orders():
        rr, ser = play(order, "repeatable read"), play(order, "serializable")
        assert not rr["failed"]
        out.append(dict(order=order, withdrawal=rr["saw"]["W"], report=rr["saw"]["R"], left=rr["left"],
                        same_as=sorted(k for k, v in alone.items() if v == rr), fails=ser["failed"]))
    with connect(DB) as c:
        server = c.execute("show server_version").fetchone()[0]
    print(json.dumps(dict(server=server, alone=alone)) [:-1] + ', "orders": [\n' + ",\n".join(json.dumps(o) for o in out) + "\n]}")


if __name__ == "__main__":
    main()

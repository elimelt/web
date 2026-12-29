"""Move crates between two PostgreSQL servers: both change, or neither does.

Needs max_prepared_transactions > 0 on both servers, and an existing,
empty file named by DECIDED. Transactions are named move-1, move-2, ...:
recover() leaves other people's alone. crash_test.py kills this program after every
line of move() and checks what recover() makes of it.
"""
import os

import psycopg


def server(dsn):
    return psycopg.connect(dsn, autocommit=True).execute


reno = server(os.environ["RENO"])
elko = server(os.environ["ELKO"])
DECIDED = os.environ["DECIDED"]


def move(t, n):
    reno("BEGIN")
    reno(f"UPDATE stock SET crates = crates - {n}")
    elko("BEGIN")
    elko(f"UPDATE stock SET crates = crates + {n}")

    reno(f"PREPARE TRANSACTION '{t}'")
    elko(f"PREPARE TRANSACTION '{t}'")
    force(t)
    reno(f"COMMIT PREPARED '{t}'")
    elko(f"COMMIT PREPARED '{t}'")


def force(t):
    with open(DECIDED, "a") as f:
        f.write(t + "\n")
        f.flush()
        os.fsync(f.fileno())


def recover():
    with open(DECIDED, "r+") as f:
        os.fsync(f.fileno())
        decided = f.read().split()
    for db in reno, elko:
        rows = db("SELECT gid FROM pg_prepared_xacts")
        for (t,) in rows.fetchall():
            if t in decided:
                db(f"COMMIT PREPARED '{t}'")
            elif t.startswith("move-"):
                db(f"ROLLBACK PREPARED '{t}'")

"""Three doctors ask to go off call at once, 200 times over. One must stay.
Also checks that an exclusion constraint refuses an overlapping booking.

  python3 retry_test.py "host=/tmp/pg port=5876 user=postgres"
"""
import sys, threading
import psycopg
from retry import go_off_call, serializable

dsn, names = sys.argv[1], ["alice", "bob", "carol"]
with psycopg.connect(dsn, autocommit=True) as c:
    c.execute("DROP TABLE IF EXISTS doctors")
    c.execute("CREATE TABLE doctors (name text PRIMARY KEY, on_call boolean NOT NULL)")
    c.execute("INSERT INTO doctors SELECT unnest(%s::text[]), true", (names,))
    conns = {n: psycopg.connect(dsn, autocommit=True) for n in names}
    calls = [0]
    for _ in range(200):
        c.execute("UPDATE doctors SET on_call = true")
        start, left = threading.Barrier(3), []
        def ask(n):
            def work(conn):
                calls[0] += 1
                return go_off_call(conn, n)
            start.wait()
            left.append(serializable(conns[n], work))
        ts = [threading.Thread(target=ask, args=(n,)) for n in names]
        for t in ts: t.start()
        for t in ts: t.join()
        on = c.execute("SELECT count(*) FROM doctors WHERE on_call").fetchone()[0]
        assert (on, sorted(left)) == (1, [False, True, True]), (on, left)
    assert calls[0] > 600, "no transaction was ever retried, so the loop was not tested"
    print("200 rounds, always one doctor left on call")

    c.execute("DROP TABLE IF EXISTS bookings; CREATE EXTENSION IF NOT EXISTS btree_gist")
    c.execute("CREATE TABLE bookings (room int, during tsrange)")
    c.execute("ALTER TABLE bookings ADD EXCLUDE USING gist (room WITH =, during WITH &&)")
    c.execute("INSERT INTO bookings VALUES (1, '[2026-01-05 09:00, 2026-01-05 10:00)')")
    c.execute("INSERT INTO bookings VALUES (1, '[2026-01-05 10:00, 2026-01-05 11:00)')")
    try:
        c.execute("INSERT INTO bookings VALUES (1, '[2026-01-05 09:30, 2026-01-05 10:30)')")
        sys.exit("overlap was accepted")
    except psycopg.errors.ExclusionViolation:
        print("overlapping booking refused")

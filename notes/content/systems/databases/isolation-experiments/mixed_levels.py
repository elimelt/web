"""Two ways to think the doctors are safe when they aren't, on PostgreSQL.

1. One statement that reads and writes, at read committed.
2. Alice's transaction at SERIALIZABLE and Bob's at each level, all 20 orders.

  python3 mixed_levels.py "host=/tmp/pg port=5961 user=postgres"
"""
import itertools, sys
import psycopg

dsn = sys.argv[1]
c = psycopg.connect(dsn, autocommit=True)
print("PostgreSQL", c.execute("SHOW server_version").fetchone()[0])


def setup():
    c.execute("DROP TABLE IF EXISTS doctors, bookings")
    c.execute("CREATE TABLE doctors (name text PRIMARY KEY, on_call boolean)")
    c.execute("INSERT INTO doctors VALUES ('Alice', true), ('Bob', true)")
    c.execute("CREATE TABLE bookings (room int, hour int, who text)")


def count(sql):
    return c.execute("SELECT count(*) FROM " + sql).fetchone()[0]


def both(sql):
    """Alice's statement, Bob's statement, then both commit."""
    setup()
    a, b = psycopg.connect(dsn), psycopg.connect(dsn)
    a.execute(sql, {"me": "Alice"})
    b.execute(sql, {"me": "Bob"})
    a.commit(); b.commit()
    a.close(); b.close()


both("""UPDATE doctors SET on_call = false WHERE name = %(me)s
        AND (SELECT count(*) FROM doctors WHERE on_call) >= 2""")
print("UPDATE with a subquery that counts: doctors left on call:", count("doctors WHERE on_call"))
both("""INSERT INTO bookings SELECT 1, 9, %(me)s
        WHERE NOT EXISTS (SELECT 1 FROM bookings WHERE room = 1 AND hour = 9)""")
print("INSERT ... WHERE NOT EXISTS: bookings of the hour:", count("bookings"))

for bob in ("READ COMMITTED", "REPEATABLE READ", "SERIALIZABLE"):
    nobody = failures = 0
    for order in sorted(set(itertools.permutations("AAABBB"))):
        setup()
        con = {w: psycopg.connect(dsn, autocommit=True) for w in "AB"}
        con["A"].execute("BEGIN ISOLATION LEVEL SERIALIZABLE")
        con["B"].execute("BEGIN ISOLATION LEVEL " + bob)
        step, seen, dead = {"A": 0, "B": 0}, {}, set()
        for w in order:
            step[w] += 1
            if w in dead:
                continue
            try:
                if step[w] == 1:
                    seen[w] = len(con[w].execute("SELECT name FROM doctors WHERE on_call").fetchall())
                elif step[w] == 3:
                    con[w].execute("COMMIT")
                elif seen[w] >= 2:
                    con[w].execute("UPDATE doctors SET on_call = false WHERE name = %s",
                                   ({"A": "Alice", "B": "Bob"}[w],))
            except psycopg.errors.SerializationFailure:
                dead.add(w)
                failures += 1
        for x in con.values():
            x.close()
        nobody += count("doctors WHERE on_call") == 0
    print(f"Alice SERIALIZABLE, Bob {bob}: nobody left on call in {nobody} of 20 orders, {failures} failed")

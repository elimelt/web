"""Runs every query the page prints, and works out by other means what its figures claim.

Prints one JSON object. The figures' tests compare their models with it, so the
page, the printed SQL and SQLite have to agree.

    python3 check.py
"""

import json
import random
import sqlite3
from pathlib import Path

HERE = Path(__file__).resolve().parent


def statements(name):
    text = "\n".join(l for l in (HERE / name).read_text().splitlines() if not l.startswith("--"))
    return [s.strip() for s in text.split(";") if s.strip()]


def shop():
    db = sqlite3.connect(":memory:")
    db.executescript((HERE / "shop.sql").read_text())
    db.executescript((HERE / "documents.sql").read_text())
    return db


def column(db, sql, *args):
    return [r[0] for r in db.execute(sql, args)]


def printed(db):
    tables, documents = statements("members.sql")
    out = {"members": sorted(column(db, tables)), "members_documents": sorted(column(db, documents))}
    out["born_lives"] = sorted(column(db, statements("born_lives.sql")[0]))
    typo = []
    for sql in statements("typo.sql"):
        try:
            typo.append(str(column(db, sql)[0]))
        except sqlite3.OperationalError as e:
            typo.append(f"error: {e}")
    # The answers printed under the statements have to be the ones SQLite gives.
    out["typo"] = typo
    out["typo_printed"] = [l[4:] for l in (HERE / "typo.sql").read_text().splitlines() if l.startswith("--> ")]
    return out


def shelves(db):
    """Records each task needs, counted as rows returned by plain queries."""
    n = lambda sql: db.execute(f"SELECT count(*) FROM ({sql})").fetchone()[0]
    docs = "SELECT DISTINCT d.rowid FROM documents d, json_each(d.doc, '$.groups') g WHERE g.value ->> 'group_name' = 'devops'"
    user = n("SELECT * FROM users WHERE username = 'martin'")
    orders = n("SELECT o.* FROM orders o JOIN users USING (user_id) WHERE username = 'martin'")
    links = n("SELECT ug.* FROM user_groups ug JOIN users USING (user_id) WHERE username = 'martin'")
    groups = n("SELECT DISTINCT g.* FROM groups g JOIN user_groups USING (group_id) JOIN users USING (user_id) WHERE username = 'martin'")
    group = n("SELECT * FROM groups WHERE group_name = 'devops'")
    members = n("SELECT ug.* FROM user_groups ug JOIN groups USING (group_id) WHERE group_name = 'devops'")
    out = {}
    for o in ("inside", "apart"):
        for g in ("inside", "apart"):
            out[f"{o} {g}"] = {
                "show": user + (orders if o == "apart" else 0) + (links + groups if g == "apart" else 0),
                "members": n(docs) if g == "inside" else group + members + n(statements("members.sql")[0]),
                "rename": n(docs) if g == "inside" else group,
                "total": n("SELECT * FROM documents") if o == "inside" else n("SELECT * FROM orders"),
                "empty": 0 if g == "inside" else 1,
            }
    return out


def joins(db):
    """Who lives in Europe, by queries with 0 to 5 joins to places."""
    out = []
    for k in range(6):
        extra = "".join(f" LEFT JOIN places p{i} ON p{i}.place_id = p{i - 1}.within" for i in range(1, k + 1))
        names = ", ".join(f"p{i}.name" for i in range(k + 1))
        out.append(sorted(column(db, f"SELECT username FROM users JOIN places p0 ON p0.place_id = lives_in{extra} WHERE 'Europe' IN ({names})")))
    return out


def circle():
    """Put Europe within Montmartre. The printed query still ends; one that also counts its steps doesn't."""
    db = shop()
    db.execute("UPDATE places SET within = 17 WHERE name = 'Europe'")
    steps = ("WITH RECURSIVE t (id, step) AS (SELECT place_id, 0 FROM places WHERE name = 'Europe' "
             "UNION SELECT place_id, step + 1 FROM places JOIN t ON within = t.id) SELECT count(*) FROM (SELECT * FROM t LIMIT 5000)")
    return {"ends": sorted(column(db, statements("born_lives.sql")[0])), "counting": column(db, steps)[0]}


def ends(people, born_at, fanout=4):
    """Rows each of three plans visits, a row again each time it is visited, for people = [(born leaf, lives leaf)], counted by SQLite.
    born_at is "us", the first country of the first continent, or "na", that continent."""
    db = sqlite3.connect(":memory:")
    db.executescript("CREATE TABLE place (id INTEGER PRIMARY KEY, up INTEGER); CREATE INDEX i ON place (up); CREATE TABLE person (id INTEGER PRIMARY KEY, born, lives)")
    level = []
    for _ in range(5):
        level.append(db.execute("INSERT INTO place (up) VALUES (NULL)").lastrowid)
    usa = None
    for _ in range(4):
        level = [db.execute("INSERT INTO place (up) VALUES (?)", (p,)).lastrowid for p in level for _ in range(fanout)]
        usa = usa or level[0]
    start = usa if born_at == "us" else 1
    db.executemany("INSERT INTO person (born, lives) VALUES (?, ?)", [(level[b], level[l]) for b, l in people])
    down = "WITH RECURSIVE t (id) AS (VALUES (?) UNION ALL SELECT place.id FROM t JOIN place ON up = t.id) "
    a = lambda sql, *x: db.execute(sql, x).fetchone()[0]
    in_a, in_europe = a(down + "SELECT count(*) FROM t", start), a(down + "SELECT count(*) FROM t", 2)
    born = a(down + "SELECT count(*) FROM person WHERE born IN t", start)
    lives = a(down + "SELECT count(*) FROM person WHERE lives IN t", 2)
    up = "WITH RECURSIVE t (id) AS (SELECT {} FROM person UNION ALL SELECT up FROM t JOIN place USING (id) WHERE up IS NOT NULL) SELECT count(*) FROM t"
    every = a(up.format("born")) + a(up.format("lives"))
    chains = a(
        "WITH RECURSIVE u (id) AS (VALUES (?) UNION ALL SELECT place.id FROM u JOIN place ON up = u.id), "
        "t (id) AS (SELECT lives FROM person WHERE born IN u UNION ALL SELECT up FROM t JOIN place USING (id) WHERE up IS NOT NULL) SELECT count(*) FROM t", start)
    answer = a("WITH RECURSIVE u (id) AS (VALUES (?) UNION ALL SELECT place.id FROM u JOIN place ON up = u.id), "
               "e (id) AS (VALUES (2) UNION ALL SELECT place.id FROM e JOIN place ON up = e.id) SELECT count(*) FROM person WHERE born IN u AND lives IN e", start)
    return {"down": in_a + in_europe + born + lives, "up": len(people) + every, "both": in_a + born + chains, "answer": answer}


def main():
    db = shop()
    rng = random.Random(7)
    crowds = [[(rng.randrange(1280), rng.randrange(1280)) for _ in range(n)] for n in (0, 1, 3, 40, 2000)]
    print(json.dumps({
        "printed": printed(db), "shelves": shelves(db), "joins": joins(db),
        "ends": [{"people": c, "born": b, **ends(c, b)} for c in crowds for b in ("us", "na")],
        "circle": circle(),
        "cypher": (HERE / "born_lives.cypher").read_text(),
        "places": db.execute("SELECT p.name, q.name FROM places p LEFT JOIN places q ON q.place_id = p.within").fetchall(),
        "documents": [json.loads(d) for d in column(db, "SELECT doc FROM documents")],
    }))


if __name__ == "__main__":
    main()

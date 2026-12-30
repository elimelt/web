"""Four nightly copies of one toy shop's database: three ways of copying, and a good copy of altered data.

One process does both jobs in turn: it copies one MiB, then makes a few sales, and so on, so every run
gives the same counts. Everything happens in a temporary folder.  python3 copies.py > copies.json
"""
import hashlib, json, random, shutil, sqlite3, sys, tempfile
from pathlib import Path

from check import judge

ITEMS, EACH, ORDERS = 4_000, 1_000, 200_000
MIB = 1 << 20
SALES_PER_MIB = 5


def shop(path, orders=ORDERS):
    db = sqlite3.connect(path, isolation_level=None)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("CREATE TABLE stock(item INTEGER PRIMARY KEY, n INTEGER, about TEXT)")
    db.execute("CREATE TABLE orders(id INTEGER PRIMARY KEY, item INTEGER, note TEXT)")
    rng = random.Random(7)
    db.execute("BEGIN")
    db.executemany("INSERT INTO stock VALUES(?,?,?)", ((i, EACH, "a" * 200) for i in range(ITEMS)))
    items = [rng.randrange(ITEMS) for _ in range(orders)]
    db.executemany("INSERT INTO orders(item, note) VALUES(?,?)", ((i, "b" * 250) for i in items))
    db.executemany("UPDATE stock SET n = n - 1 WHERE item = ?", ((i,) for i in items))
    db.execute("COMMIT")
    db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    return db, rng


def sell(db, rng, times):
    for _ in range(times):
        item = rng.randrange(ITEMS)
        db.execute("BEGIN")
        db.execute("INSERT INTO orders(item, note) VALUES(?,?)", (item, "b" * 250))
        db.execute("UPDATE stock SET n = n - 1 WHERE item = ?", (item,))
        db.execute("COMMIT")


def file_copy(db, rng, source, target, sales=SALES_PER_MIB):
    """Read shop.db from front to back, as any copying program does, and nothing else."""
    done = 0
    with open(source, "rb") as src, open(target, "wb") as out:
        while chunk := src.read(MIB):
            out.write(chunk)
            sell(db, rng, sales)
            done += sales
    return done


def quiet_copy(db, rng, source, target):
    """The same, on an evening when nobody buys anything while it runs."""
    return file_copy(db, rng, source, target, sales=0)


def own_copy(db, rng, source, target):
    """SQLite's own backup, one MiB of pages at a time."""
    done = 0

    def between(*_):
        nonlocal done
        sell(db, rng, SALES_PER_MIB)
        done += SALES_PER_MIB

    out = sqlite3.connect(target)
    db.backup(out, pages=MIB // 4096, progress=between)
    out.close()
    return done


def altered(db, rng, source, target):
    """The good way of copying, after somebody has changed the note of every order."""
    db.execute("UPDATE orders SET note = 'something else'")
    return own_copy(db, rng, source, target)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def complaints(copy):
    """What single questions to the copy get as an answer."""
    db = sqlite3.connect(f"file:{copy}?immutable=1", uri=True)
    answers = {}
    for sql in ("SELECT n FROM stock WHERE item = 5", "SELECT count(*) FROM orders", "SELECT max(id) FROM orders", "SELECT sum(n) FROM stock"):
        try:
            answers[sql] = db.execute(sql).fetchone()[0]
        except sqlite3.DatabaseError as error:
            answers[sql] = str(error)
    try:
        answers["integrity_check"] = db.execute("PRAGMA integrity_check(3)").fetchall()
    except sqlite3.DatabaseError as error:
        answers["integrity_check"] = str(error)
    db.close()
    return answers


def night(folder, name, copier):
    source, target = folder / f"{name}.db", folder / f"{name}-copy.db"
    db, rng = shop(source)
    sell(db, rng, 400)  # the evening's trade, all of it confirmed to customers
    receipt = {"orders": db.execute("SELECT count(*) FROM orders").fetchone()[0], "delivered": ITEMS * EACH}
    log = Path(f"{source}-wal").stat().st_size
    during = copier(db, rng, source, target)
    verdict = judge(target, receipt)
    again = target.with_suffix(".restored")
    shutil.copyfile(target, again)
    same = digest(again) == digest(target)
    db.close()
    return dict(name=name, receipt=receipt, log_mib_at_start=round(log / MIB, 1), sold_during_copy=during,
                copy_mib=round(target.stat().st_size / MIB, 1), complaints=complaints(target), restored_file_has_same_checksum=same, verdict=verdict)


def run():
    with tempfile.TemporaryDirectory() as t:
        t = Path(t)
        return [night(t, "file copied while it sells", file_copy),
                night(t, "file copied while nobody buys", quiet_copy),
                night(t, "database's own backup while it sells", own_copy),
                night(t, "database's own backup of altered orders", altered)]


if __name__ == "__main__":
    json.dump(dict(sqlite=sqlite3.sqlite_version, nights=run()), sys.stdout, indent=1)
    print()

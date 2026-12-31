"""Rows missing from three copies of a SQLite database in WAL mode, and what PRAGMA integrity_check answers.

The writer keeps its connection open, as a running service does.  python3 wal-copy.py > wal-copy.txt
"""
import shutil, sqlite3, tempfile
from pathlib import Path

print("SQLite", sqlite3.sqlite_version)
with tempfile.TemporaryDirectory() as folder:
    live = Path(folder) / "live.db"
    db = sqlite3.connect(live, isolation_level=None)
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("CREATE TABLE t(id INTEGER PRIMARY KEY, body BLOB)")
    db.execute("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 100000) INSERT INTO t(body) SELECT randomblob(200) FROM n")
    db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    for _ in range(400):  # 400 transactions, each committed; they are in live.db-wal
        db.execute("INSERT INTO t(body) VALUES (randomblob(200))")
    rows = db.execute("SELECT count(*) FROM t").fetchone()[0]

    def report(name, copy):
        c = sqlite3.connect(copy)
        got, check = c.execute("SELECT count(*) FROM t").fetchone()[0], c.execute("PRAGMA integrity_check").fetchone()[0]
        c.close()
        print(f"{name:32} integrity_check: {check}   rows missing: {rows - got}")

    shutil.copyfile(live, one := Path(folder) / "one.db")
    report("live.db copied alone", one)
    shutil.copyfile(live, two := Path(folder) / "two.db")
    shutil.copyfile(f"{live}-wal", f"{two}-wal")
    report("live.db and live.db-wal copied", two)
    db.execute("VACUUM INTO ?", (str(three := Path(folder) / "three.db"),))
    report("VACUUM INTO", three)
    db.close()

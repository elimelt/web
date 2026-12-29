"""One UPDATE of one 116-byte record in SQLite, and the checkpoint after it, so
that strace can show every byte written. The table has 100,000 records with
random keys. Run in an empty directory:
  strace -y -e trace=pwrite64,fdatasync,write python3 one_update.py 2>&1 | grep -A30 'write.*update'"""
import os, random, sqlite3

random.seed(1)
db = sqlite3.connect("kv.db", isolation_level=None)
db.execute("PRAGMA page_size=4096")
db.execute("PRAGMA journal_mode=WAL")
db.execute("CREATE TABLE kv(k BLOB PRIMARY KEY, v BLOB) WITHOUT ROWID")
keys = [b"%016x" % random.getrandbits(64) for _ in range(100_000)]
db.execute("BEGIN")
for k in keys:
    db.execute("INSERT INTO kv VALUES (?, ?)", (k, random.randbytes(100)))
db.execute("COMMIT")
db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
os.write(1, b"update\n")
db.execute("UPDATE kv SET v = ? WHERE k = ?", (random.randbytes(100), keys[5]))
os.write(1, b"checkpoint\n")
db.execute("PRAGMA wal_checkpoint")

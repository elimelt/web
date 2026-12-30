"""Two questions about SQLite's page writes, answered with counts, not times.

1. Bytes written per byte updated, for three commit sizes and two cache sizes.
   wchar is what the process passed to write(); write_bytes counts a page of
   the operating system's cache once, however often it was written over.
2. How many pages one insert changes in a table that grew in random order.

Run in an empty directory: python3 -I commit_cache.py > results-commit-cache.txt"""
import collections, os, random, sqlite3

RECORD = 116


def io():
    with open("/proc/self/io") as f:
        return {k: int(v) for k, v in (line.split(": ") for line in f)}


def build(path, n, seed):
    r = random.Random(seed)
    for end in ("", "-wal", "-shm"):
        if os.path.exists(path + end):
            os.remove(path + end)
    db = sqlite3.connect(path, isolation_level=None)
    db.execute("PRAGMA page_size=4096")
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA synchronous=NORMAL")
    db.execute("CREATE TABLE kv(k BLOB PRIMARY KEY, v BLOB) WITHOUT ROWID")
    keys = [b"%016x" % r.getrandbits(64) for _ in range(n)]
    db.execute("BEGIN")
    db.executemany("INSERT INTO kv VALUES (?, ?)", ((k, r.randbytes(100)) for k in keys))
    db.execute("COMMIT")
    db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
    return db, keys, r


print("SQLite", sqlite3.sqlite_version)
db, keys, r = build("kv.db", 1_000_000, 1)
updates = 200_000
print("cache MiB  records per commit  wchar  write_bytes  (per byte updated)")
for cache in (32, 512):
    db.execute(f"PRAGMA cache_size=-{cache * 1024}")
    for batch in (1000, 50_000, 100_000):
        a = io()
        for _ in range(updates // batch):
            db.execute("BEGIN")
            for _ in range(batch):
                db.execute("UPDATE kv SET v = ? WHERE k = ?", (r.randbytes(100), r.choice(keys)))
            db.execute("COMMIT")
        db.execute("PRAGMA wal_checkpoint(TRUNCATE)")
        b = io()
        w, d = ((b[c] - a[c]) / updates / RECORD for c in ("wchar", "write_bytes"))
        print(f"{cache:9}  {batch:18,}  {w:5.1f}  {d:11.1f}")

db, keys, r = build("kv.db", 300_000, 2)
db.execute("PRAGMA wal_autocheckpoint=0")
pages, inserts, before = collections.Counter(), 20_000, 0
for _ in range(inserts):
    db.execute("INSERT INTO kv VALUES (?, ?)", (b"%016x" % r.getrandbits(64), r.randbytes(100)))
    size = os.path.getsize("kv.db-wal")
    pages[round((size - before) / 4120)] += 1
    before = size
print("\npages changed by one insert, of", f"{inserts:,}")
for n, times in sorted(pages.items()):
    print(f"{n:3} pages  {times:6,}  {times / inserts:6.1%}")

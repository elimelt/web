"""A timed restore of a toy shop: one database and 5,000 small files, from a backup folder to an empty one.

Before each run the backup is written out and dropped from the page cache, so it's read from the disk.
python3 restore.py > restore.json   (run it with nothing else going on)
"""
import hashlib, json, os, random, shutil, statistics, sys, tempfile, time
from pathlib import Path

import copies
from check import judge

FILES, BYTES, ORDERS, RUNS = 5_000, 60_000, 600_000, 5


def digest(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def forget(path):
    fd = os.open(path, os.O_RDONLY)
    os.fsync(fd)
    os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
    os.close(fd)


def make(root):
    """The live shop, and its backup with a list of checksums and the receipt."""
    live, kept = root / "live", root / "backup"
    (live / "files").mkdir(parents=True)
    (kept / "files").mkdir(parents=True)
    db, rng = copies.shop(live / "shop.db", ORDERS)
    noise = random.Random(3)
    for i in range(FILES):
        (kept / "files" / f"{i:05}.bin").write_bytes(noise.randbytes(BYTES))
    receipt = {"orders": ORDERS, "delivered": copies.ITEMS * copies.EACH}
    copies.own_copy(db, rng, None, kept / "shop.db")
    db.close()
    sums = {str(p.relative_to(kept)): digest(p) for p in sorted(kept.rglob("*")) if p.is_file()}
    return kept, receipt, sums


def restore(kept, receipt, sums, target):
    for name in sums:
        forget(kept / name)
    t = [time.perf_counter()]
    (target / "files").mkdir(parents=True)
    for name in sums:
        shutil.copyfile(kept / name, target / name)
    os.sync()
    t.append(time.perf_counter())
    wrong = [name for name, s in sums.items() if digest(target / name) != s]
    t.append(time.perf_counter())
    verdict = judge(target / "shop.db", receipt)
    t.append(time.perf_counter())
    assert not wrong and verdict["good"], (wrong, verdict)
    return dict(zip(("copy", "checksums", "questions"), (round(b - a, 3) for a, b in zip(t, t[1:]))))


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(dir="/var/tmp") as folder:
        root = Path(folder)
        kept, receipt, sums = make(root)
        size = sum((kept / n).stat().st_size for n in sums)
        runs = []
        for i in range(RUNS):
            runs.append(restore(kept, receipt, sums, root / f"new{i}"))
            shutil.rmtree(root / f"new{i}")
        middle = {k: statistics.median(r[k] for r in runs) for k in runs[0]}
        json.dump(dict(files=FILES, mib=round(size / 2**20), database_mib=round((kept / "shop.db").stat().st_size / 2**20),
                       runs=runs, median=middle), sys.stdout, indent=1)
        print()

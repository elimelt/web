"""Bigtable tablet-serving refinements, measured on RocksDB.

RocksDB descends from LevelDB, whose tablet layout (log, memtable, immutable
SSTables with an in-memory block index and per-file Bloom filters) follows the
Bigtable paper. Three experiments, each a separate subcommand:

  bloom     data blocks read per point lookup, for keys that are present and
            absent, as a function of the number of SSTables a read must merge
            and the Bloom filter size (Section 6, "Bloom filters").
  block     bytes read from SSTable files per 1000-byte random lookup, and
            lookups per second, as a function of the block size (Section 7,
            "every 1000-byte read moves a 64KB block").
  recovery  time to open a tablet after its server died with recent writes
            only in the commit log (replayed into a memtable), versus after a
            minor compaction (Section 6, "Speeding up tablet recovery").

Each prints one JSON object per configuration and seed on stdout.
Usage (from this directory, with rocksdict installed):

  python bench.py bloom    --dir /path/to/scratch > results/bloom.jsonl
  python bench.py block    --dir /path/to/scratch > results/block.jsonl
  python bench.py recovery --dir /path/to/scratch > results/recovery.jsonl
"""

import argparse
import json
import os
import random
import shutil
import subprocess
import sys
import time

import rocksdict as rd

VALUE = 1000  # bytes per value, as in the paper's benchmarks


def key(i: int) -> bytes:
    return b"row%010d" % i


def stats(opts: rd.Options) -> dict:
    out = {}
    for line in opts.get_statistics().splitlines():
        parts = line.split()
        if len(parts) >= 4 and parts[1] == "COUNT":
            out[parts[0]] = int(parts[3])
    return out


def delta(after: dict, before: dict, name: str) -> int:
    return after.get(name, 0) - before.get(name, 0)


def base_options(block_size=4096, bloom_bits=0, direct=False):
    o = rd.Options(raw_mode=True)
    o.create_if_missing(True)
    o.enable_statistics()
    o.set_compression_type(rd.DBCompressionType.none())
    o.set_disable_auto_compactions(True)
    o.set_level_zero_slowdown_writes_trigger(1 << 20)
    o.set_level_zero_stop_writes_trigger(1 << 20)
    o.set_write_buffer_size(512 << 20)
    o.set_max_write_buffer_number(4)
    if direct:
        o.set_use_direct_reads(True)
    t = rd.BlockBasedOptions()
    t.set_block_size(block_size)
    if bloom_bits:
        t.set_bloom_filter(bloom_bits, False)  # full (not block-based) filter
    # RocksDB's default block cache is left in place. The bloom experiment
    # counts block-cache hits plus misses, i.e. every data block a lookup
    # touches, so the cache's size does not affect its numbers.
    o.set_block_based_table_factory(t)
    return o


def rocksdb_version(path: str) -> str:
    for name in os.listdir(path):
        if name.startswith("OPTIONS-"):
            for line in open(os.path.join(path, name)):
                if "rocksdb_version" in line:
                    return line.split("=")[1].strip()
    return "?"


def payload(rng: random.Random) -> bytes:
    return rng.randbytes(VALUE)


# ---- bloom --------------------------------------------------------------------


def run_bloom(args):
    n, lookups = args.keys, args.lookups
    for seed in range(args.seeds):
        for files in (1, 4, 16):
            for bits in (0, 5, 10):
                path = os.path.join(args.dir, f"bloom-{seed}-{files}-{bits}")
                shutil.rmtree(path, ignore_errors=True)
                opts = base_options(bloom_bits=bits)
                db = rd.Rdict(path, opts)
                rng = random.Random(seed)
                order = list(range(n))
                rng.shuffle(order)  # each SSTable then spans the whole key range
                per = n // files
                for f in range(files):
                    for i in order[f * per:(f + 1) * per]:
                        db.put(key(2 * i), payload(rng))  # even rows exist
                    db.flush()  # a minor compaction: memtable -> SSTable
                nfiles = len(db.live_files())
                version = rocksdb_version(path)
                for kind in ("absent", "present"):
                    sample = [rng.randrange(n) for _ in range(lookups)]
                    before = stats(opts)
                    found = 0
                    for i in sample:
                        found += db.get(key(2 * i + (kind == "absent"))) is not None
                    after = stats(opts)
                    blocks = delta(after, before, "rocksdb.block.cache.data.miss") + delta(
                        after, before, "rocksdb.block.cache.data.hit"
                    )
                    print(json.dumps({
                        "exp": "bloom", "seed": seed, "sstables": nfiles, "bloom_bits": bits,
                        "kind": kind, "lookups": lookups, "found": found,
                        "data_blocks_per_get": blocks / lookups,
                        "filter_useful": delta(after, before, "rocksdb.bloom.filter.useful"),
                        "filter_positive": delta(after, before, "rocksdb.bloom.filter.full.positive"),
                        "filter_true_positive": delta(after, before, "rocksdb.bloom.filter.full.true.positive"),
                        "rocksdb": version,
                    }), flush=True)
                db.close()
                rd.Rdict.destroy(path)


# ---- block --------------------------------------------------------------------


def rchar() -> int:
    with open("/proc/self/io") as f:
        for line in f:
            if line.startswith("rchar:"):
                return int(line.split()[1])
    raise RuntimeError("no rchar")


def run_block(args):
    n, lookups = args.keys, args.lookups
    for seed in range(args.seeds):
        for bs in (4096, 16384, 65536):
            path = os.path.join(args.dir, f"block-{seed}-{bs}")
            shutil.rmtree(path, ignore_errors=True)
            rng = random.Random(seed)
            db = rd.Rdict(path, base_options(block_size=bs))
            for i in range(n):
                db.put(key(i), payload(rng))
            db.flush()
            db.close()
            # Reopen with fill_cache off, so no lookup is served from the
            # block cache and every lookup reads its block from the file;
            # direct I/O bypasses the OS page cache as well.
            for direct in (False, True):
                opts = base_options(block_size=bs, direct=direct)
                db = rd.Rdict(path, opts)
                ro = rd.ReadOptions()
                ro.fill_cache(False)
                db.set_read_options(ro)
                version = rocksdb_version(path)
                for i in [rng.randrange(n) for _ in range(2000)]:  # warm-up
                    db.get(key(i))
                sample = [rng.randrange(n) for _ in range(lookups)]
                before = stats(opts)
                r0, t0 = rchar(), time.perf_counter()
                for i in sample:
                    assert db.get(key(i)) is not None
                t1, r1 = time.perf_counter(), rchar()
                after = stats(opts)
                sst_bytes = delta(after, before, "rocksdb.non.last.level.read.bytes") + delta(
                    after, before, "rocksdb.last.level.read.bytes")
                print(json.dumps({
                    "exp": "block", "seed": seed, "block_size": bs, "direct_io": direct,
                    "lookups": lookups,
                    "data_blocks_per_get": (delta(after, before, "rocksdb.block.cache.data.miss")
                                            + delta(after, before, "rocksdb.block.cache.data.hit")) / lookups,
                    "sst_bytes_per_get": sst_bytes / lookups,
                    "syscall_bytes_per_get": (r1 - r0) / lookups,
                    "gets_per_sec": lookups / (t1 - t0), "rocksdb": version,
                }), flush=True)
                db.close()
            rd.Rdict.destroy(path)


# ---- recovery -----------------------------------------------------------------


def dir_bytes(path: str, suffix: str) -> int:
    return sum(os.path.getsize(os.path.join(path, f)) for f in os.listdir(path) if f.endswith(suffix))


def write_then_die(args):
    """Child process for `recovery`: write, optionally flush, then exit
    without closing the database, as a crashed tablet server would. The
    commit log is flushed to the OS first, so it survives the exit."""
    rng = random.Random(args.seed)
    db = rd.Rdict(args.path, base_options())
    n = (args.mb << 20) // VALUE
    ids = list(range(n))
    rng.shuffle(ids)
    for i in ids:
        db.put(key(i), payload(rng))
    if args.flush:
        db.flush()  # minor compaction before the tablet moves
    db.flush_wal(True)
    print(key(ids[0]).decode(), flush=True)
    os._exit(0)


def run_recovery(args):
    for seed in range(args.seeds):
        for mb in (16, 64, 256):
            for compact_first in (False, True):
                path = os.path.join(args.dir, f"rec-{seed}-{mb}-{int(compact_first)}")
                shutil.rmtree(path, ignore_errors=True)
                out = subprocess.run(
                    [sys.executable, os.path.abspath(__file__), "_writer", "--dir", args.dir, "--path", path,
                     "--mb", str(mb), "--seed", str(seed), "--flush", str(int(compact_first))],
                    check=True, capture_output=True, text=True,
                ).stdout.strip()
                probe = out.encode()
                log_bytes = dir_bytes(path, ".log")
                sst_bytes = dir_bytes(path, ".sst")
                # The new tablet server opens the tablet read-only: RocksDB
                # replays the log into a memtable and writes nothing, as in
                # Bigtable's recovery from METADATA redo points.
                t0 = time.perf_counter()
                db = rd.Rdict(path, base_options(), access_type=rd.AccessType.read_only())
                t1 = time.perf_counter()
                ok = db.get(probe) is not None
                db.close()
                # A read-write open replays the log too, and by default then
                # writes the recovered memtable out as a level-0 SSTable.
                t2 = time.perf_counter()
                db = rd.Rdict(path, base_options())
                t3 = time.perf_counter()
                version = rocksdb_version(path)
                db.close()
                print(json.dumps({
                    "exp": "recovery", "seed": seed, "data_mb": mb, "minor_compaction_first": compact_first,
                    "log_mb": log_bytes / 2**20, "sst_mb": sst_bytes / 2**20,
                    "open_readonly_seconds": t1 - t0, "open_readwrite_seconds": t3 - t2,
                    "probe_found": ok, "rocksdb": version,
                }), flush=True)
                rd.Rdict.destroy(path)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("exp", choices=["bloom", "block", "recovery", "_writer"])
    p.add_argument("--dir", required=True)
    p.add_argument("--seeds", type=int, default=3)
    p.add_argument("--keys", type=int, default=100_000)
    p.add_argument("--lookups", type=int, default=20_000)
    p.add_argument("--path")  # _writer only
    p.add_argument("--mb", type=int)  # _writer only
    p.add_argument("--seed", type=int)  # _writer only
    p.add_argument("--flush", type=int)  # _writer only
    args = p.parse_args()
    os.makedirs(args.dir, exist_ok=True)
    {"bloom": run_bloom, "block": run_block, "recovery": run_recovery, "_writer": write_then_die}[args.exp](args)


if __name__ == "__main__":
    sys.exit(main())

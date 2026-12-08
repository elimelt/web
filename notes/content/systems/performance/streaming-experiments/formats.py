"""Scan one table stored as CSV, Parquet and Arrow IPC (Feather V2) with pyarrow.

The table is the file-system metadata of this machine: one row per entry under
/usr, /opt, /var and /etc (path, extension, depth, size, blocks, mtime, mode,
nlink, uid, gid, inode), collected with os.lstat and sorted by path.

    python formats.py make DIR          # collect the table, write the files
    python formats.py scan DIR ROUNDS   # one JSON line per scan

Every scan runs with use_threads=False, after the file has been read once, so
it measures one core decoding page-cached data. For each scan the harness
records wall time, the read system calls and bytes the kernel counted in
/proc/self/io (syscr, rchar), minor page faults, and the bytes the result
holds in Arrow's memory pool (a memory-mapped Arrow column holds none).
"""

import json
import os
import resource
import sys
import time

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.csv as csv
import pyarrow.feather as feather
import pyarrow.ipc as ipc
import pyarrow.parquet as pq

ROOTS = ["/usr", "/opt", "/var", "/etc"]
FORMATS = ["csv", "parquet-snappy", "parquet-none", "feather-none", "feather-lz4"]
FILES = {
    "csv": "files.csv",
    "parquet-snappy": "files.snappy.parquet",
    "parquet-none": "files.none.parquet",
    "feather-none": "files.none.arrow",
    "feather-lz4": "files.lz4.arrow",
}
COLUMN = "size"


def collect():
    rows = {k: [] for k in ["path", "ext", "depth", "size", "blocks", "mtime_ns", "mode", "nlink", "uid", "gid", "inode"]}
    for root in ROOTS:
        for dirpath, dirnames, filenames in os.walk(root):
            dirnames.sort()
            for name in sorted(dirnames + filenames):
                p = os.path.join(dirpath, name)
                try:
                    st = os.lstat(p)
                except OSError:
                    continue
                rows["path"].append(p)
                rows["ext"].append(os.path.splitext(name)[1][1:].lower())
                rows["depth"].append(p.count("/"))
                rows["size"].append(st.st_size)
                rows["blocks"].append(st.st_blocks)
                rows["mtime_ns"].append(st.st_mtime_ns)
                rows["mode"].append(st.st_mode)
                rows["nlink"].append(st.st_nlink)
                rows["uid"].append(st.st_uid)
                rows["gid"].append(st.st_gid)
                rows["inode"].append(st.st_ino)
    types = {"depth": pa.int32(), "mode": pa.int32(), "nlink": pa.int32(), "uid": pa.int32(), "gid": pa.int32()}
    t = pa.table({k: pa.array(v, type=types.get(k)) for k, v in rows.items()})
    return t.sort_by("path")


def make(d):
    os.makedirs(d, exist_ok=True)
    t = collect()
    csv.write_csv(t, os.path.join(d, FILES["csv"]))
    pq.write_table(t, os.path.join(d, FILES["parquet-snappy"]), compression="snappy")
    pq.write_table(t, os.path.join(d, FILES["parquet-none"]), compression="none")
    feather.write_feather(t, os.path.join(d, FILES["feather-none"]), compression="uncompressed")
    feather.write_feather(t, os.path.join(d, FILES["feather-lz4"]), compression="lz4")
    info = {
        "rows": t.num_rows,
        "columns": t.num_columns,
        "arrow_bytes": t.nbytes,
        "column_arrow_bytes": t.column(COLUMN).nbytes,
        "files": {f: os.path.getsize(os.path.join(d, n)) for f, n in FILES.items()},
        "parquet_row_groups": pq.ParquetFile(os.path.join(d, FILES["parquet-snappy"])).num_row_groups,
        "pyarrow": pa.__version__,
    }
    print(json.dumps(info))


def proc_io():
    out = {}
    with open("/proc/self/io") as f:
        for line in f:
            k, v = line.split(":")
            out[k] = int(v)
    return out


def scan_once(d, fmt, what):
    path = os.path.join(d, FILES[fmt])
    cols = None if what == "table" else [COLUMN]
    io0 = proc_io()
    ru0 = resource.getrusage(resource.RUSAGE_SELF)
    pool0 = pa.total_allocated_bytes()
    t0 = time.perf_counter()
    if fmt == "csv":
        t = csv.read_csv(
            path,
            read_options=csv.ReadOptions(use_threads=False),
            convert_options=csv.ConvertOptions(include_columns=cols),
        )
    elif fmt.startswith("parquet"):
        t = pq.read_table(path, columns=cols, use_threads=False, memory_map=False)
    elif what == "column-api" or fmt == "feather-lz4":
        t = feather.read_table(path, columns=cols, memory_map=True, use_threads=False)
    else:
        # Uncompressed Arrow IPC: map the file and select the column from the
        # zero-copy batches. (In pyarrow 26, read_table(columns=...) on a
        # mapped file copies the whole record-batch body into the pool; the
        # "column-api" scan records that.)
        with pa.memory_map(path) as src:
            t = ipc.open_file(src, options=ipc.IpcReadOptions(use_threads=False)).read_all()
        if cols:
            t = t.select(cols)
    total = pc.sum(t.column(COLUMN)).as_py()
    t1 = time.perf_counter()
    pool1 = pa.total_allocated_bytes()
    ru1 = resource.getrusage(resource.RUSAGE_SELF)
    io1 = proc_io()
    rec = {
        "format": fmt,
        "what": what,
        "sec": t1 - t0,
        "rows": t.num_rows,
        "syscr": io1["syscr"] - io0["syscr"],
        "rchar": io1["rchar"] - io0["rchar"],
        "minflt": ru1.ru_minflt - ru0.ru_minflt,
        "pool_bytes": pool1 - pool0,
        "result_bytes": t.nbytes,
        "check": total,
    }
    del t
    return rec


def variants():
    for fmt in FORMATS:
        for what in ["table", "column"]:
            yield fmt, what
    yield "feather-none", "column-api"


def scan(d, rounds):
    for f in FILES.values():  # bring every file into the page cache
        with open(os.path.join(d, f), "rb") as fh:
            while fh.read(1 << 20):
                pass
    for fmt, what in variants():  # one untimed scan each, so code and pools are warm
        scan_once(d, fmt, what)
    for r in range(rounds):
        for fmt, what in variants():
            rec = scan_once(d, fmt, what)
            rec["round"] = r
            rec["pid"] = os.getpid()
            print(json.dumps(rec), flush=True)


if __name__ == "__main__":
    if sys.argv[1] == "make":
        make(sys.argv[2])
    elif sys.argv[1] == "scan":
        scan(sys.argv[2], int(sys.argv[3]))
    else:
        sys.exit(__doc__)

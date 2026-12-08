"""A small MapReduce engine on multiprocessing, and the jobs measured in the note.

Map tasks read a contiguous split of the input, partition their output with
Hadoop's default HashPartitioner on Text keys, sort each partition by
(key, tag) and write it to a local file. Reduce task r reads partition r from
every map task, merges the sorted runs with heapq.merge and reduces each key
group. Tasks run on a pool of worker processes; the driver starts the reduce
phase only after every map task has finished, as Hadoop does by default once
all map outputs are needed for the merge.

Usage: python -I mr.py DATA_DIR WORK_DIR OUT.json [--runs N] [--procs P]
DATA_DIR is the nycflights13 package's data/ directory (PyPI nycflights13 0.0.3).
"""
import operator, argparse, collections, csv, heapq, io, json, os, pickle, platform, shutil, sys, time, zipfile
from multiprocessing import Pool


def text_hash(key: str) -> int:
    """org.apache.hadoop.io.Text.hashCode(): WritableComparator.hashBytes, a Java int."""
    h = 1
    for b in key.encode("utf-8"):
        h = (31 * h + (b - 256 if b > 127 else b)) & 0xFFFFFFFF
    return h - (1 << 32) if h >= (1 << 31) else h


def hash_partition(key: str, r: int) -> int:
    """org.apache.hadoop.mapreduce.lib.partition.HashPartitioner.getPartition."""
    return (text_hash(key) & 0x7FFFFFFF) % r


# Column of the join key in each input, and which dimension table it joins.
FLIGHT_COL = {"tailnum": 11, "carrier": 9, "dest": 13}
DIM = {"tailnum": ("planes.csv", 0), "carrier": ("airlines.csv", 0)}

KEY = operator.itemgetter(0, 1)
KEY0 = operator.itemgetter(0)
G = {}  # per-process copy of the job's inputs, set by the pool initializer


def init(flights, dims, workdir):
    G["flights"], G["dims"], G["workdir"] = flights, dims, workdir


def skew_plan(keys_sample, n_total, r, budget):
    """Pig's PartitionSkewedKeys rule: a key whose estimated record count needs
    more than one reducer's budget gets ceil(count / budget) reducers, assigned
    as consecutive ranges, wrapping round the R reducers."""
    counts = collections.Counter(keys_sample)
    plan, cur = {}, 0
    for key, c in sorted(counts.items()):
        est = c / len(keys_sample) * n_total
        need = -(-int(est) // budget)
        if need <= 1:
            continue
        need = min(need, r)
        plan[key] = (cur, need)
        cur = (cur + need) % r
    return plan


def map_task(args):
    t0 = time.perf_counter()
    job, task, lo, hi, side, key, r, plan, combine = args
    rows = G["flights"][lo:hi] if side == "flights" else G["dims"]
    col = FLIGHT_COL[key] if side == "flights" else DIM[key][1]
    tag = 1 if side == "flights" else 0
    parts = [[] for _ in range(r)]
    rr = {}
    if job == "count":
        cnt = collections.Counter(line.split(",", col + 1)[col] for line in rows) if combine else None
        if combine:
            for k, c in cnt.items():
                parts[hash_partition(k, r)].append((k, c))
        else:
            for line in rows:
                k = line.split(",", col + 1)[col]
                parts[hash_partition(k, r)].append((k, 1))
    else:
        for line in rows:
            k = line.split(",", col + 1)[col]
            if k in plan:
                start, n = plan[k]
                if tag == 0:  # replicate the dimension record to every reducer of the range
                    for i in range(n):
                        parts[(start + i) % r].append((k, 0, line))
                    continue
                i = rr.get(k, 0)
                rr[k] = (i + 1) % n
                parts[(start + i) % r].append((k, tag, line))
            else:
                parts[hash_partition(k, r)].append((k, tag, line))
    nbytes, nrec = [], []
    for p, recs in enumerate(parts):
        recs.sort(key=KEY0 if job == "count" else KEY)  # by (key, tag) only, as a composite-key secondary sort would
        blob = pickle.dumps(recs, protocol=5)
        with open(os.path.join(G["workdir"], f"m{task}-p{p}"), "wb") as f:
            f.write(blob)
        nbytes.append(len(blob))
        nrec.append(len(recs))
    return {"task": task, "side": side, "start": t0, "end": time.perf_counter(), "bytes": nbytes, "records": nrec}


def reduce_task(args):
    t0 = time.perf_counter()
    job, p, n_maps = args
    runs, nbytes = [], 0
    for m in range(n_maps):
        with open(os.path.join(G["workdir"], f"m{m}-p{p}"), "rb") as f:
            blob = f.read()
        nbytes += len(blob)
        runs.append(pickle.loads(blob))
    n_in = sum(len(x) for x in runs)
    out = []
    if job == "count":
        cur, s = None, 0
        for k, c in heapq.merge(*runs, key=KEY0):
            if k != cur:
                if cur is not None:
                    out.append(f"{cur},{s}")
                cur, s = k, 0
            s += c
        if cur is not None:
            out.append(f"{cur},{s}")
    else:
        cur, dim = None, None
        for k, tag, line in heapq.merge(*runs, key=KEY):  # (key, tag) order: the dimension record first
            if k != cur:
                cur, dim = k, None
            if tag == 0:
                dim = line
            elif dim is not None:
                out.append(line + "," + dim)
    with open(os.path.join(G["workdir"], f"out-{p}"), "w") as f:
        f.write("\n".join(out))
    return {"task": p, "start": t0, "end": time.perf_counter(), "records": n_in, "bytes": nbytes, "out": len(out)}


def broadcast_task(args):
    t0 = time.perf_counter()
    task, lo, hi, key = args
    col = FLIGHT_COL[key]
    table = {line.split(",", 1)[0]: line for line in G["dims"]}  # each map task builds the hash table
    out = []
    for line in G["flights"][lo:hi]:
        d = table.get(line.split(",", col + 1)[col])
        if d is not None:
            out.append(line + "," + d)
    with open(os.path.join(G["workdir"], f"bout-{task}"), "w") as f:
        f.write("\n".join(out))
    return {"task": task, "start": t0, "end": time.perf_counter(), "out": len(out)}


def run_job(pool, flights, workdir, job, key, r, n_maps, variant):
    for name in os.listdir(workdir):
        os.remove(os.path.join(workdir, name))
    n = len(flights)
    bounds = [(i * n // n_maps, (i + 1) * n // n_maps) for i in range(n_maps)]
    t0 = time.perf_counter()
    if variant == "broadcast":
        res = pool.map(broadcast_task, [(i, lo, hi, key) for i, (lo, hi) in enumerate(bounds)], chunksize=1)
        t1 = time.perf_counter()
        return {"wall": t1 - t0, "map_phase": t1 - t0, "out": sum(x["out"] for x in res),
                "map": [{"dur": x["end"] - x["start"]} for x in res]}
    plan = {}
    if variant == "skewed":
        col = FLIGHT_COL[key]
        sample = [flights[i].split(",", col + 1)[col] for i in range(0, n, 100)]  # a 1% systematic sample
        plan = skew_plan(sample, n, r, n // r)
    tasks = [(job, i, lo, hi, "flights", key, r, plan, variant == "combiner") for i, (lo, hi) in enumerate(bounds)]
    if job == "join":
        tasks.append((job, n_maps, 0, 0, "dims", key, r, plan, False))
    ms = pool.map(map_task, tasks, chunksize=1)
    t1 = time.perf_counter()
    rs = pool.map(reduce_task, [(job, p, len(tasks)) for p in range(r)], chunksize=1)
    t2 = time.perf_counter()
    return {"wall": t2 - t0, "map_phase": t1 - t0, "reduce_phase": t2 - t1,
            "plan": {k: list(v) for k, v in plan.items()},
            "shuffle_bytes": sum(sum(x["bytes"]) for x in ms),
            "shuffle_records": sum(sum(x["records"]) for x in ms),
            "out": sum(x["out"] for x in rs),
            "map": [{"dur": x["end"] - x["start"]} for x in ms],
            "reduce": [{"task": x["task"], "records": x["records"], "bytes": x["bytes"], "out": x["out"],
                        "start": x["start"] - t1, "dur": x["end"] - x["start"]} for x in rs]}


def reference(flights, dims_by_key, key):
    """Inner join size computed directly, to check every job's output count."""
    col = FLIGHT_COL[key]
    have = {line.split(",", 1)[0] for line in dims_by_key[key]}
    return sum(1 for line in flights if line.split(",", col + 1)[col] in have)


CONFIGS = [
    # (name, job, key, R, variant)
    ("join-tailnum-r4", "join", "tailnum", 4, "hash"),
    ("join-carrier-r4", "join", "carrier", 4, "hash"),
    ("join-tailnum-r8", "join", "tailnum", 8, "hash"),
    ("join-carrier-r8", "join", "carrier", 8, "hash"),
    ("join-carrier-r8-skewed", "join", "carrier", 8, "skewed"),
    ("broadcast-tailnum", "broadcast", "tailnum", 0, "broadcast"),
    ("broadcast-carrier", "broadcast", "carrier", 0, "broadcast"),
    ("count-dest-r4", "count", "dest", 4, "hash"),
    ("count-dest-r4-combiner", "count", "dest", 4, "combiner"),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("data"); ap.add_argument("work"); ap.add_argument("out")
    ap.add_argument("--runs", type=int, default=5); ap.add_argument("--procs", type=int, default=2)
    ap.add_argument("--maps", type=int, default=8); ap.add_argument("--only", default="")
    a = ap.parse_args()
    with zipfile.ZipFile(os.path.join(a.data, "flights.csv.zip")) as z:
        flights = z.read("flights.csv").decode().splitlines()[1:]
    dims = {}
    for key, (fname, _) in DIM.items():
        with open(os.path.join(a.data, fname)) as f:
            dims[key] = f.read().splitlines()[1:]
    os.makedirs(a.work, exist_ok=True)
    refs = {k: reference(flights, dims, k) for k in DIM}
    results = {"meta": {"python": sys.version.split()[0], "platform": platform.platform(), "flights": len(flights),
                        "planes": len(dims["tailnum"]), "airlines": len(dims["carrier"]), "maps": a.maps,
                        "procs": a.procs, "runs": a.runs, "reference_join_rows": refs}, "runs": {}}
    configs = [c for c in CONFIGS if not a.only or c[0] in a.only.split(",")]
    for run in range(a.runs):
        for name, job, key, r, variant in configs:
            ds = dims.get(key, [])
            with Pool(a.procs, initializer=init, initargs=(flights, ds, a.work)) as pool:
                pool.map(len, [[0]] * a.procs)  # start the workers before timing
                res = run_job(pool, flights, a.work, job, key, r, a.maps, variant)
            if job in ("join", "broadcast"):
                assert res["out"] == refs[key], (name, res["out"], refs[key])
            results["runs"].setdefault(name, []).append(res)
            print(f"run {run} {name}: wall {res['wall']:.3f}s", file=sys.stderr)
    shutil.rmtree(a.work, ignore_errors=True)
    with open(a.out, "w") as f:
        json.dump(results, f)


if __name__ == "__main__":
    main()

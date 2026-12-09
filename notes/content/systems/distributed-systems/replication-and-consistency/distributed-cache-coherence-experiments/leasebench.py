#!/usr/bin/env python3
"""Look-aside cache with and without memcache-style leases.

Real Redis (cache) and real PostgreSQL (store), both started by this script on
Unix sockets in a scratch directory. Reader processes run the look-aside read
path on Zipf-distributed keys; writer processes update the store and then
delete the cache entry. Three cache protocols:

  none   plain look-aside: GET; on miss SELECT, then SET.
  token  a miss returns a lease token; DEL invalidates every outstanding token;
         SET succeeds only with a valid token (stops stale sets).
  lease  token plus the rate limit of Nishtala et al. (NSDI 2013, 3.2.1): one
         token per key at a time; other missing readers are told to wait and
         retry (stops stale sets and thundering herds).

The protocol runs as Lua scripts inside Redis, so each step is atomic at the
cache server, as it is inside memcached.

Values are version numbers. A read is counted stale when it returns version v
for key k although a write of a newer version of k had already finished its
cache delete before the read started (CLOCK_MONOTONIC is shared by all
processes on one machine).

Usage: leasebench.py --out results.json [--seconds 15] [--seeds 5]
"""
import argparse
import json
import multiprocessing as mp
import os
import platform
import shutil
import subprocess
import sys
import time

import numpy as np

PGBIN = "/usr/lib/postgresql/16/bin"

LGET = """
local v = redis.call('GET', KEYS[1])
if v then return {0, v} end
local mode = ARGV[1]
if mode == 'lease' then
  if redis.call('EXISTS', KEYS[2]) == 1 then return {2, ''} end
  local t = redis.call('INCR', 'lease:ctr')
  redis.call('SET', KEYS[2], t, 'PX', ARGV[2])
  return {1, tostring(t)}
else
  local t = redis.call('INCR', 'lease:ctr')
  redis.call('SADD', KEYS[2], t)
  redis.call('PEXPIRE', KEYS[2], ARGV[2])
  return {1, tostring(t)}
end
"""

LSET = """
local mode = ARGV[1]
local ok = 0
if mode == 'lease' then
  ok = (redis.call('GET', KEYS[2]) == ARGV[2]) and 1 or 0
else
  ok = redis.call('SISMEMBER', KEYS[2], ARGV[2])
end
if ok == 1 then
  redis.call('SET', KEYS[1], ARGV[3])
  redis.call('DEL', KEYS[2])
end
return ok
"""

LDEL = """
redis.call('DEL', KEYS[1])
redis.call('DEL', KEYS[2])
return 1
"""


def zipf_keys(rng, n_keys, s, size):
    ranks = np.arange(1, n_keys + 1, dtype=np.float64)
    cdf = np.cumsum(ranks ** (-s))
    cdf /= cdf[-1]
    return np.minimum(np.searchsorted(cdf, rng.random(size)), n_keys - 1)


def connect(cfg):
    import psycopg
    import redis
    r = redis.Redis(unix_socket_path=cfg["redis_sock"])
    db = psycopg.connect(host=cfg["pg_sockdir"], port=cfg["pg_port"], user="postgres",
                         dbname="postgres", autocommit=True)
    return r, db


def wait_start(ready, go, tstart):
    ready.put(1)
    go.wait()
    t_start = tstart.value
    while time.monotonic_ns() < t_start:
        time.sleep(0.0002)
    return t_start


def reader(idx, cfg, ready, go, tstart, q):
    import psycopg  # noqa: F401
    r, db = connect(cfg)
    lget = r.register_script(LGET)
    lset = r.register_script(LSET)
    rng = np.random.default_rng(cfg["seed"] * 1000 + idx)
    keys = zipf_keys(rng, cfg["keys"], cfg["zipf"], 400_000)
    mode = cfg["mode"]
    lease_ms = str(cfg["lease_ms"])
    wait_s = cfg["wait_ms"] / 1000.0
    cur = db.cursor()
    t0s, ks, vs = [], [], []
    db_reads = np.zeros(cfg["keys"], dtype=np.int64)
    lat = []
    sets_ok = sets_rej = waits = 0
    i = 0
    t_start = wait_start(ready, go, tstart)
    t_end = t_start + int(cfg["seconds"] * 1e9)
    while True:
        t0 = time.monotonic_ns()
        if t0 >= t_end:
            break
        k = int(keys[i]); i += 1
        ck, lk = f"k:{k}", f"L:{k}"
        while True:
            if mode == "none":
                v = r.get(ck)
                if v is not None:
                    ver = int(v); break
                cur.execute("SELECT ver FROM kv WHERE k = %s", (k,))
                ver = cur.fetchone()[0]
                db_reads[k] += 1
                r.set(ck, ver)
                sets_ok += 1
                break
            status, payload = lget(keys=[ck, lk], args=[mode, lease_ms])
            if status == 0:
                ver = int(payload); break
            if status == 2:
                waits += 1
                time.sleep(wait_s)
                continue
            token = payload
            cur.execute("SELECT ver FROM kv WHERE k = %s", (k,))
            ver = cur.fetchone()[0]
            db_reads[k] += 1
            if lset(keys=[ck, lk], args=[mode, token, ver]):
                sets_ok += 1
            else:
                sets_rej += 1
            break
        t1 = time.monotonic_ns()
        t0s.append(t0); ks.append(k); vs.append(ver); lat.append(t1 - t0)
    q.put(("r", idx, np.array(t0s, dtype=np.int64), np.array(ks, dtype=np.int32),
           np.array(vs, dtype=np.int64), np.array(lat, dtype=np.int64), db_reads,
           sets_ok, sets_rej, waits))


def writer(idx, cfg, ready, go, tstart, q):
    r, db = connect(cfg)
    ldel = r.register_script(LDEL)
    rng = np.random.default_rng(cfg["seed"] * 1000 + 500 + idx)
    keys = zipf_keys(rng, cfg["keys"], cfg["zipf"], 400_000)
    period = cfg["writers"] / cfg["write_rate"]
    cur = db.cursor()
    ks, vers, tdel = [], [], []
    i = 0
    t_start = wait_start(ready, go, tstart)
    t_end = t_start + int(cfg["seconds"] * 1e9)
    nxt = time.monotonic()
    while time.monotonic_ns() < t_end:
        k = int(keys[i]); i += 1
        cur.execute("UPDATE kv SET ver = ver + 1 WHERE k = %s RETURNING ver", (k,))
        ver = cur.fetchone()[0]
        if cfg["mode"] == "none":
            r.delete(f"k:{k}")
        else:
            ldel(keys=[f"k:{k}", f"L:{k}"])
        tdel.append(time.monotonic_ns()); ks.append(k); vers.append(ver)
        nxt += period
        d = nxt - time.monotonic()
        if d > 0:
            time.sleep(d)
    q.put(("w", idx, np.array(ks, dtype=np.int32), np.array(vers, dtype=np.int64),
           np.array(tdel, dtype=np.int64)))


def start_servers(base, pg_port):
    shutil.rmtree(base, ignore_errors=True)
    os.makedirs(base)
    pgdata = os.path.join(base, "pgdata")
    subprocess.run([f"{PGBIN}/initdb", "-D", pgdata, "-U", "postgres", "--auth=trust", "-N"],
                   check=True, capture_output=True)
    opts = (f"-c listen_addresses='' -c unix_socket_directories='{base}' -c port={pg_port} "
            "-c synchronous_commit=off -c shared_buffers=64MB -c max_connections=64")
    subprocess.run([f"{PGBIN}/pg_ctl", "-D", pgdata, "-l", os.path.join(base, "pg.log"),
                    "-o", opts, "-w", "start"], check=True, capture_output=True)
    rsock = os.path.join(base, "redis.sock")
    rp = subprocess.Popen(["redis-server", "--port", "0", "--unixsocket", rsock,
                           "--save", "", "--appendonly", "no", "--dir", base],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        if os.path.exists(rsock):
            break
        time.sleep(0.05)
    return pgdata, rp, rsock


def stop_servers(pgdata, rp):
    rp.terminate(); rp.wait()
    subprocess.run([f"{PGBIN}/pg_ctl", "-D", pgdata, "-m", "fast", "-w", "stop"], capture_output=True)


def one_run(cfg):
    import psycopg
    import redis
    r = redis.Redis(unix_socket_path=cfg["redis_sock"])
    r.flushall()
    with psycopg.connect(host=cfg["pg_sockdir"], port=cfg["pg_port"], user="postgres",
                         dbname="postgres", autocommit=True) as db:
        db.execute("DROP TABLE IF EXISTS kv")
        db.execute("CREATE TABLE kv (k int PRIMARY KEY, ver bigint NOT NULL)")
        db.execute("INSERT INTO kv SELECT g, 0 FROM generate_series(0, %s) g", (cfg["keys"] - 1,))
        db.execute("VACUUM ANALYZE kv")
    # Start warm: every key cached at its current version, so every database
    # read in the run is caused by an invalidation.
    pipe = r.pipeline(transaction=False)
    for k in range(cfg["keys"]):
        pipe.set(f"k:{k}", 0)
    pipe.execute()
    q = mp.Queue(); ready = mp.Queue(); go = mp.Event(); tstart = mp.Value("q", 0)
    procs = [mp.Process(target=reader, args=(i, cfg, ready, go, tstart, q)) for i in range(cfg["readers"])]
    procs += [mp.Process(target=writer, args=(i, cfg, ready, go, tstart, q)) for i in range(cfg["writers"])]
    for p in procs:
        p.start()
    for _ in procs:
        ready.get()
    tstart.value = time.monotonic_ns() + 200_000_000
    go.set()
    got = [q.get() for _ in procs]
    for p in procs:
        p.join()
    R = [g for g in got if g[0] == "r"]
    W = [g for g in got if g[0] == "w"]
    t0 = np.concatenate([g[2] for g in R]); rk = np.concatenate([g[3] for g in R])
    rv = np.concatenate([g[4] for g in R]); lat = np.concatenate([g[5] for g in R])
    dbr = sum(g[6] for g in R)
    sets_ok = sum(g[7] for g in R); sets_rej = sum(g[8] for g in R); waits = sum(g[9] for g in R)
    wk = np.concatenate([g[2] for g in W]); wv = np.concatenate([g[3] for g in W])
    wt = np.concatenate([g[4] for g in W])
    # Newest version whose delete had completed before each read began.
    stale = 0
    episodes = set()
    ages = []
    order = np.lexsort((wt, wk))
    wk, wv, wt = wk[order], wv[order], wt[order]
    for k in np.unique(rk):
        sel = rk == k
        lo, hi = np.searchsorted(wk, k, "left"), np.searchsorted(wk, k, "right")
        if hi == lo:
            continue
        kt, kv = wt[lo:hi], np.maximum.accumulate(wv[lo:hi])
        pos = np.searchsorted(kt, t0[sel], "right") - 1
        must = np.where(pos >= 0, kv[np.clip(pos, 0, None)], 0)
        bad = rv[sel] < must
        stale += int(bad.sum())
        if bad.any():
            # Age: time since the delete of the newest version the read missed.
            first_del = {}
            for tt, vv in zip(kt, wv[lo:hi]):
                first_del.setdefault(int(vv), int(tt))
            for t_read, m_ver in zip(t0[sel][bad], must[bad]):
                episodes.add((int(k), int(m_ver)))
                ages.append(t_read - first_del[int(m_ver)])
    # Entries still stale after all clients stopped (they persist until the next write).
    with psycopg.connect(host=cfg["pg_sockdir"], port=cfg["pg_port"], user="postgres",
                         dbname="postgres", autocommit=True) as db:
        dbv = dict(db.execute("SELECT k, ver FROM kv").fetchall())
    persist = 0; cached = 0
    for key in r.scan_iter("k:*"):
        k = int(key.split(b":")[1]); cached += 1
        if int(r.get(key)) < dbv[k]:
            persist += 1
    writes_per_key = np.bincount(wk, minlength=cfg["keys"])
    hot = np.argsort(-writes_per_key)[:10]
    return {
        "reads": int(len(rv)), "writes": int(len(wk)), "db_reads": int(dbr.sum()),
        "stale_reads": stale, "stale_episodes": len(episodes),
        "stale_age_p50_ms": float(np.percentile(ages, 50) / 1e6) if ages else None,
        "stale_age_max_ms": float(max(ages) / 1e6) if ages else None,
        "persistent_stale_keys": persist, "cached_keys": cached,
        "read_rate": float(len(rv) / cfg["seconds"]), "write_rate": float(len(wk) / cfg["seconds"]),
        "sets_ok": int(sets_ok), "sets_rejected": int(sets_rej), "waits": int(waits),
        "lat_p50_us": float(np.percentile(lat, 50) / 1e3), "lat_p99_us": float(np.percentile(lat, 99) / 1e3),
        "lat_p999_us": float(np.percentile(lat, 99.9) / 1e3),
        "hot10_db_reads_per_write": float(dbr[hot].sum() / max(1, writes_per_key[hot].sum())),
        "key0_db_reads_per_write": float(dbr[0] / max(1, writes_per_key[0])),
        "key0_writes": int(writes_per_key[0]),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--seconds", type=float, default=15)
    ap.add_argument("--seeds", type=int, default=5)
    ap.add_argument("--readers", type=int, default=16)
    ap.add_argument("--writers", type=int, default=2)
    ap.add_argument("--write-rate", type=float, default=500)
    ap.add_argument("--keys", type=int, default=10000)
    ap.add_argument("--zipf", type=float, default=0.99)
    ap.add_argument("--modes", default="none,token,lease")
    ap.add_argument("--base", default="/home/claude/scratch/r10-leases/srv/run")
    ap.add_argument("--pg-port", type=int, default=8703)
    a = ap.parse_args()
    pgdata, rp, rsock = start_servers(a.base, a.pg_port)
    out = {"config": vars(a), "env": {
        "python": sys.version.split()[0], "platform": platform.platform(),
        "redis": subprocess.run(["redis-server", "--version"], capture_output=True, text=True).stdout.strip(),
        "postgres": subprocess.run([f"{PGBIN}/postgres", "--version"], capture_output=True, text=True).stdout.strip(),
        "affinity": sorted(os.sched_getaffinity(0))}, "runs": []}
    try:
        for seed in range(a.seeds):
            for mode in a.modes.split(","):
                cfg = dict(mode=mode, seed=seed, seconds=a.seconds, readers=a.readers, writers=a.writers,
                           write_rate=a.write_rate, keys=a.keys, zipf=a.zipf, lease_ms=10000, wait_ms=1,
                           redis_sock=rsock, pg_sockdir=a.base, pg_port=a.pg_port)
                res = one_run(cfg)
                res.update(mode=mode, seed=seed)
                out["runs"].append(res)
                print(json.dumps(res), flush=True)
                with open(a.out, "w") as f:
                    json.dump(out, f, indent=1)
    finally:
        stop_servers(pgdata, rp)


if __name__ == "__main__":
    main()

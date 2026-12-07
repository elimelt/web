"""Experiment 2: group commit.

Single-row INSERT transactions from N concurrent pgbench clients. For each
(mode, N) it resets pg_stat_wal, runs pgbench for DURATION seconds and records
commits/s, WAL syncs (pg_stat_wal.wal_sync) and commits per sync.

  python3 groupcommit.py --rep 1 >> groupcommit.jsonl     # one repetition
Run under: flock /tmp/locks/bench.lock taskset -c 2,3 (see run_bench.sh)
"""
import argparse, json, os, re, subprocess, time
import psycopg

BIN = "/usr/lib/postgresql/16/bin"
DSN = "host=127.0.0.1 port=18843 user=postgres dbname=postgres"
HERE = os.path.dirname(os.path.abspath(__file__))
MODES = {
    "sync_on": "-c synchronous_commit=on",
    "commit_delay_60": "-c synchronous_commit=on -c commit_delay=60",
    "sync_off": "-c synchronous_commit=off",
}
CLIENTS = [1, 2, 4, 8, 16, 32, 64]


def q(conn, sql):
    return conn.execute(sql).fetchone()


def run_one(mode, n, duration):
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute("CHECKPOINT")
        c.execute("TRUNCATE t RESTART IDENTITY")
        c.execute("CHECKPOINT")
        c.execute("SELECT pg_stat_reset_shared('wal')")
        commits0 = q(c, "SELECT xact_commit FROM pg_stat_database WHERE datname='postgres'")[0]
    env = dict(os.environ, PGOPTIONS=MODES[mode])
    cmd = [f"{BIN}/pgbench", "-h", "127.0.0.1", "-p", "18843", "-U", "postgres", "-n",
           "-M", "prepared", "-f", os.path.join(HERE, "insert.sql"),
           "-c", str(n), "-j", str(min(n, 2)), "-T", str(duration), "postgres"]
    out = subprocess.run(cmd, env=env, capture_output=True, text=True, check=True).stdout
    time.sleep(1.5)  # let the WAL writer and exiting backends flush their stats
    with psycopg.connect(DSN, autocommit=True) as c:
        commits1 = q(c, "SELECT xact_commit FROM pg_stat_database WHERE datname='postgres'")[0]
        rec, fpi, nbytes, writes, syncs, sync_ms = q(c, "SELECT wal_records, wal_fpi, wal_bytes, wal_write, wal_sync, wal_sync_time FROM pg_stat_wal")
        rows = q(c, "SELECT count(*) FROM t")[0]
    tx = int(re.search(r"number of transactions actually processed: (\d+)", out).group(1))
    tps = float(re.search(r"tps = ([\d.]+)", out).group(1))
    lat = float(re.search(r"latency average = ([\d.]+) ms", out).group(1))
    return dict(mode=mode, clients=n, duration=duration, tx=tx, tps=tps, latency_ms=lat,
                rows=rows, db_commits=commits1 - commits0, wal_records=rec, wal_fpi=fpi,
                wal_bytes=int(nbytes), wal_write=writes, wal_sync=syncs,
                wal_sync_ms=sync_ms, tx_per_sync=(tx / syncs) if syncs else None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--rep", type=int, default=1)
    ap.add_argument("--duration", type=int, default=10)
    ap.add_argument("--clients", type=str, default=None)
    a = ap.parse_args()
    clients = [int(x) for x in a.clients.split(",")] if a.clients else CLIENTS
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute("CREATE TABLE IF NOT EXISTS t (id bigserial PRIMARY KEY, client int) WITH (autovacuum_enabled = off)")
    for n in clients:
        for mode in MODES:
            r = run_one(mode, n, a.duration)
            r["rep"] = a.rep
            print(json.dumps(r), flush=True)


if __name__ == "__main__":
    main()

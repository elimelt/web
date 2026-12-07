"""Experiment 3b: crash-recovery time against the WAL written since the last checkpoint.

The cluster runs with checkpoint_timeout = 1h and max_wal_size = 4GB, so no
checkpoint starts during the load. Each trial: start, CHECKPOINT, run pgbench's
TPC-B-like workload (scale 50, 8 clients, synchronous_commit off) until
TARGET MiB of WAL lie past the checkpoint's redo pointer, SIGKILL every server
process, restart, and read the startup process's log lines:
  "redo starts at A", "redo done at B ... elapsed: X s", and the end-of-recovery
  checkpoint's "checkpoint complete: ... total=Y s".
Between the kill and the restart, pg_waldump --stats summarizes the WAL past the
redo pointer (record count, full-page-image bytes, commit records); this is not
part of any timing.

  python3 redo.py <datadir> --targets 128,512,1024,1536 --reps 1 >> redo.jsonl
"""
import argparse, json, os, re, subprocess, time
import psycopg
from crash import BIN, DSN, pg_ctl, kill_all


def lsn(s):
    hi, lo = s.split("/")
    return (int(hi, 16) << 32) | int(lo, 16)


def wal_stats(datadir, start):
    """Record count, FPI bytes and commit records in the WAL from start to its end."""
    out = subprocess.run([f"{BIN}/pg_waldump", "--stats=record", "-p", f"{datadir}/pg_wal", "-s", start],
                         capture_output=True, text=True).stdout
    tot = re.search(r"^Total\s+(\d+)\s+(\d+) \[[\d.]+%\]\s+(\d+) \[[\d.]+%\]", out, re.M)
    com = re.search(r"^Transaction/COMMIT\s+(\d+)", out, re.M)
    return dict(wal_records=int(tot.group(1)), wal_rec_bytes=int(tot.group(2)), wal_fpi_bytes=int(tot.group(3)),
                wal_commits=int(com.group(1)) if com else None)


def trial(datadir, target_mb):
    pg_ctl(datadir, "start")
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute("CHECKPOINT")
        redo0_s = c.execute("SELECT redo_lsn::text FROM pg_control_checkpoint()").fetchone()[0]
        redo0 = lsn(redo0_s)
    env = dict(os.environ, PGOPTIONS="-c synchronous_commit=off")
    pb = subprocess.Popen([f"{BIN}/pgbench", "-h", "127.0.0.1", "-p", "18843", "-U", "postgres",
                           "-n", "-M", "prepared", "-c", "8", "-j", "2", "-T", "600", "bench"],
                          env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    t0 = time.time()
    with psycopg.connect(DSN, autocommit=True) as c:
        while True:
            cur = lsn(c.execute("SELECT pg_current_wal_lsn()::text").fetchone()[0])
            if cur - redo0 >= target_mb * 2**20:
                break
            time.sleep(0.05)
    load_s = time.time() - t0
    off = os.path.getsize(f"{datadir}/../log.txt")
    kill_all(datadir)
    pb.wait()
    st = wal_stats(datadir, redo0_s)
    t1 = time.time()
    pg_ctl(datadir, "start")
    ready_s = time.time() - t1
    pg_ctl(datadir, "-m fast stop")
    log = open(f"{datadir}/../log.txt").read()[off:]
    a = re.search(r"redo starts at (\S+)", log).group(1)
    m = re.search(r"redo done at (\S+) system usage: CPU: user: ([\d.]+) s, system: ([\d.]+) s, elapsed: ([\d.]+) s", log)
    ck = re.search(r"checkpoint complete: wrote (\d+) buffers .*?total=([\d.]+) s", log)
    return dict(target_mb=target_mb, load_s=round(load_s, 2), redo_start=a, redo_end=m.group(1),
                redo_mb=round((lsn(m.group(1)) - lsn(a)) / 2**20, 1),
                redo_cpu_user_s=float(m.group(2)), redo_cpu_sys_s=float(m.group(3)),
                redo_elapsed_s=float(m.group(4)),
                eor_ckpt_buffers=int(ck.group(1)) if ck else None,
                eor_ckpt_s=float(ck.group(2)) if ck else None,
                start_to_ready_s=round(ready_s, 2), **st)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("datadir")
    ap.add_argument("--targets", default="128,512,1024,1536")
    ap.add_argument("--reps", type=int, default=1)
    a = ap.parse_args()
    for rep in range(a.reps):
        for t in [int(x) for x in a.targets.split(",")]:
            r = trial(a.datadir, t)
            r["rep"] = rep
            print(json.dumps(r), flush=True)


if __name__ == "__main__":
    main()

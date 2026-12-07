"""Experiment 3a: are acknowledged commits durable across a crash?

THREADS client threads insert rows with client-chosen ids in autocommit mode and
record each id once its COMMIT has returned. After a random 2-5 s, SIGKILL is
sent to the postmaster and every backend at once. The server is restarted
(crash recovery), and the acknowledged ids are compared with the table.

  python3 crash.py --mode on --crashes 5 >> crash.jsonl
Run under flock /tmp/locks/bench.lock taskset -c 2,3, with the cluster stopped.
"""
import argparse, json, os, random, re, signal, subprocess, threading, time
import psycopg

BIN = "/usr/lib/postgresql/16/bin"
DSN = "host=127.0.0.1 port=18843 user=postgres dbname=postgres"
THREADS = 8


def pg_ctl(datadir, *args):
    subprocess.run(["su", "postgres", "-c", f"{BIN}/pg_ctl -D {datadir} -l {datadir}/../log.txt -w " + " ".join(args)],
                   check=True, capture_output=True)


def kill_all(datadir):
    """SIGKILL the postmaster and all of its children in one kill() burst."""
    pm = int(open(f"{datadir}/postmaster.pid").readline())
    kids = []
    for p in os.listdir("/proc"):
        if p.isdigit():
            try:
                ppid = int(open(f"/proc/{p}/stat").read().rsplit(")", 1)[1].split()[1])
            except (OSError, IndexError):
                continue
            if ppid == pm:
                kids.append(int(p))
    for pid in [pm] + kids:
        try:
            os.kill(pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
    # The killed processes are reparented to this machine's init, which reaps
    # them with some delay; PostgreSQL refuses to start while the old
    # postmaster's PID still exists, even as a zombie.
    deadline = time.time() + 60
    while time.time() < deadline and any(os.path.exists(f"/proc/{p}") for p in [pm] + kids):
        time.sleep(0.05)
    return 1 + len(kids)


def worker(tid, mode, acked, unacked, stop):
    try:
        conn = psycopg.connect(DSN, autocommit=True, options=f"-c synchronous_commit={mode}")
    except psycopg.Error:
        return
    seq = 0
    while not stop.is_set():
        rid = tid * 10**9 + seq
        try:
            conn.execute("INSERT INTO acked (id) VALUES (%s)", (rid,))
        except psycopg.Error:
            unacked.append(rid)   # in flight when the server died
            return
        acked.append(rid)
        seq += 1


def one_crash(datadir, mode, log_offset):
    pg_ctl(datadir, "start")
    with psycopg.connect(DSN, autocommit=True) as c:
        c.execute("CREATE TABLE IF NOT EXISTS acked (id bigint PRIMARY KEY)")
        c.execute("TRUNCATE acked")
        c.execute("CHECKPOINT")
    acked = [[] for _ in range(THREADS)]
    unacked = [[] for _ in range(THREADS)]
    stop = threading.Event()
    ts = [threading.Thread(target=worker, args=(i, mode, acked[i], unacked[i], stop)) for i in range(THREADS)]
    for t in ts:
        t.start()
    time.sleep(random.uniform(2, 5))
    nproc = kill_all(datadir)
    for t in ts:
        t.join()
    stop.set()
    t0 = time.time()
    pg_ctl(datadir, "start")
    restart_s = time.time() - t0
    with psycopg.connect(DSN, autocommit=True) as c:
        present = {r[0] for r in c.execute("SELECT id FROM acked")}
    pg_ctl(datadir, "-m fast stop")
    all_acked = [x for a in acked for x in a]
    in_flight = [x for u in unacked for x in u]
    lost = [x for x in all_acked if x not in present]
    log = open(f"{datadir}/../log.txt").read()[log_offset:]
    redo = re.search(r"redo done at \S+ system usage: .*?elapsed: ([\d.]+) s", log)
    return dict(mode=mode, killed_processes=nproc, acked=len(all_acked), lost_acked=len(lost),
                present=len(present), in_flight=len(in_flight),
                in_flight_committed=sum(1 for x in in_flight if x in present),
                restart_s=round(restart_s, 3), redo_elapsed_s=float(redo.group(1)) if redo else None)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("datadir")
    ap.add_argument("--mode", choices=["on", "off"], required=True)
    ap.add_argument("--crashes", type=int, default=5)
    a = ap.parse_args()
    for i in range(a.crashes):
        off = os.path.getsize(f"{a.datadir}/../log.txt")
        r = one_crash(a.datadir, a.mode, off)
        r["crash"] = i
        print(json.dumps(r), flush=True)


if __name__ == "__main__":
    main()

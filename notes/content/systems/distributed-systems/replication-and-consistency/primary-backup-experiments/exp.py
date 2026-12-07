"""Primary-backup experiments on PostgreSQL 16 streaming replication.

    python exp.py latency  RUNS OUT.jsonl
    python exp.py crash    TRIALS OUT.jsonl
    python exp.py partition TRIALS OUT.jsonl

Every trial builds a fresh primary and standby (cluster.py); the standby streams
through proxy.py with a 1 ms one-way delay. Each record is one JSON line.
"""
import json, os, random, signal, statistics, sys, threading, time
import psycopg
import cluster as c

DELAY_MS = 1.0
CLIENTS = 8


def fresh_cluster(sync_names="standby1"):
    c.teardown()
    c.init_primary()
    c.start("p")
    c.start_proxy(DELAY_MS)
    c.make_standby()
    with psycopg.connect(c.dsn("p"), autocommit=True) as conn:
        conn.execute("create table t(client int, seq int, primary key (client, seq))")
        conn.execute(f"alter system set synchronous_standby_names = '{sync_names}'")
        conn.execute("select pg_reload_conf()")
        for _ in range(100):
            r = conn.execute("select sync_state from pg_stat_replication").fetchall()
            if r == [("sync",)]:
                break
            time.sleep(0.05)
        else:
            raise RuntimeError(f"standby not sync: {r}")


def latency(runs, out):
    modes = ["off", "local", "remote_write", "on", "remote_apply"]
    for run in range(runs):
        fresh_cluster()
        order = modes[:]
        random.Random(run).shuffle(order)
        with psycopg.connect(c.dsn("p"), autocommit=True) as conn:
            for mode in order:
                conn.execute(f"set synchronous_commit = {mode}")
                for i in range(100):  # warm-up
                    conn.execute("insert into t values (%s, %s)", (-1 - run, i + 100000 * modes.index(mode)))
                lat = []
                for i in range(1000):
                    t0 = time.perf_counter()
                    conn.execute("insert into t values (%s, %s)", (run, i + 100000 * modes.index(mode)))
                    lat.append((time.perf_counter() - t0) * 1000)
                lat.sort()
                rec = dict(exp="latency", run=run, mode=mode, n=len(lat), mean=statistics.fmean(lat),
                           p50=lat[len(lat) // 2], p99=lat[int(len(lat) * 0.99)], max=lat[-1])
                print(json.dumps(rec), file=out, flush=True)
                print(rec["run"], mode, round(rec["p50"], 3), round(rec["p99"], 3), file=sys.stderr)
    c.teardown()


class Writer(threading.Thread):
    """Inserts (client, 0), (client, 1), ... and records what was acknowledged."""

    def __init__(self, cid, mode, timeout_ms):
        super().__init__(daemon=True)
        self.cid, self.mode, self.timeout_ms = cid, mode, timeout_ms
        self.acked = []          # (seq, time acked)
        self.warned = set()      # seqs whose ack carried a NOTICE/WARNING
        self.failed = []         # seqs that raised (no ack)
        self.stop = False
        self.notices = []

    def watchdog(self):
        cancelled_at = None
        while not self.stop:
            t = self.op_start
            if t is not None and t != cancelled_at and time.monotonic() - t > self.timeout_ms / 1000:
                cancelled_at = t
                try:
                    self.conn.cancel_safe()
                except Exception:
                    pass
            time.sleep(0.01)

    def run(self):
        try:
            conn = psycopg.connect(c.dsn("p"), autocommit=True)
        except Exception:
            return
        conn.add_notice_handler(lambda d: self.notices.append(d.message_primary))
        conn.execute(f"set synchronous_commit = {self.mode}")
        self.conn = conn
        self.op_start = None
        if self.timeout_ms:
            # a client-side timeout: cancel the statement if it has run too long,
            # as drivers with a query timeout do (statement_timeout does not cover
            # the commit's wait for the standby)
            threading.Thread(target=self.watchdog, daemon=True).start()
        seq = 0
        while not self.stop:
            n0 = len(self.notices)
            try:
                self.op_start = time.monotonic()
                conn.execute("insert into t values (%s, %s)", (self.cid, seq))
                self.op_start = None
                self.acked.append((seq, time.monotonic()))
                if len(self.notices) > n0:
                    self.warned.add(seq)
            except Exception as e:
                self.op_start = None
                self.failed.append(seq)
                if conn.closed or conn.broken:
                    return
            seq += 1


def rows(which):
    with psycopg.connect(c.dsn(which), autocommit=True) as conn:
        return set(conn.execute("select client, seq from t where client >= 0").fetchall())


def promote():
    """Promotes the standby without pg_ctl's wait (which polls every 100 ms) and
    returns the time until a write on it first succeeds, in ms, twice."""
    t0 = time.monotonic()
    c.pg("pg_ctl", "-D", c.S, "-W", "promote")
    conn = psycopg.connect(c.dsn("s"), autocommit=True)
    while True:
        try:
            conn.execute("insert into t values (-9, 0)")
            break
        except psycopg.errors.ReadOnlySqlTransaction:
            time.sleep(0.0005)
    conn.close()
    t2 = time.monotonic()
    return (t2 - t0) * 1000, (t2 - t0) * 1000


def crash(trials, out):
    modes = ["local", "remote_write", "on"]
    rng = random.Random(452)
    for trial in range(trials):
        for mode in modes:
            fresh_cluster()
            ws = [Writer(i, mode, 0) for i in range(CLIENTS)]
            for w in ws:
                w.start()
            run_for = 2.0 + rng.random()
            time.sleep(run_for)
            # machine crash: freeze every primary process, drop the link, then kill
            tc = time.monotonic()
            pids = c.signal_all("p", signal.SIGSTOP)
            c.kill_proxy()
            for p in pids:
                try:
                    os.kill(p, signal.SIGKILL)
                except ProcessLookupError:
                    pass
            for w in ws:
                w.stop = True
            for w in ws:
                w.join(timeout=5)
            prom_ms, first_write_ms = promote()
            have = rows("s")
            acked = {(w.cid, s) for w in ws for s, _ in w.acked}
            lost = acked - have
            extra = have - acked
            rec = dict(exp="crash", trial=trial, mode=mode, run_s=run_for, acked=len(acked),
                       lost=len(lost), committed_unacked=len(extra),
                       tput=len(acked) / run_for, promote_ms=prom_ms, first_write_ms=first_write_ms)
            print(json.dumps(rec), file=out, flush=True)
            print(trial, mode, rec["acked"], rec["lost"], rec["committed_unacked"],
                  round(prom_ms), round(first_write_ms), file=sys.stderr)
    c.teardown()


def partition(trials, out):
    conds = [("local", 0), ("on", 0), ("on", 1000)]
    rng = random.Random(7)
    for trial in range(trials):
        for mode, tmo in conds:
            fresh_cluster()
            ws = [Writer(i, mode, tmo) for i in range(CLIENTS)]
            for w in ws:
                w.start()
            time.sleep(2.0 + rng.random())
            tcut = time.monotonic()
            c.kill_proxy()            # link between primary and standby cut
            prom_ms, _ = promote()   # the standby is promoted; the old primary keeps running
            time.sleep(3.0)          # clients keep talking to the old primary
            for w in ws:
                w.stop = True
            time.sleep(1.2)          # let the last cancelled statements return
            have_new = rows("s")
            # old primary may have sessions hung in a sync-rep wait; read it anyway
            have_old = rows("p")
            acked = {(w.cid, s) for w in ws for s, _ in w.acked}
            acked_after = {(w.cid, s) for w in ws for s, t in w.acked if t > tcut}
            warned = {(w.cid, s) for w in ws for s in w.warned}
            rec = dict(exp="partition", trial=trial, mode=mode, timeout_ms=tmo,
                       acked=len(acked), acked_after_cut=len(acked_after),
                       acked_missing_on_new=len(acked - have_new),
                       acked_with_warning=len(warned & acked),
                       old_only_rows=len(have_old - have_new), promote_ms=prom_ms)
            print(json.dumps(rec), file=out, flush=True)
            print(trial, mode, tmo, rec, file=sys.stderr)
            c.teardown()
            for w in ws:
                w.join(timeout=2)


if __name__ == "__main__":
    what, n, path = sys.argv[1], int(sys.argv[2]), sys.argv[3]
    with open(path, "a") as out:
        {"latency": latency, "crash": crash, "partition": partition}[what](n, out)

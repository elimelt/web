"""Replication lag and session guarantees in PostgreSQL 16 streaming replication.

One trial builds a fresh cluster on Unix sockets: a primary, a near standby
(s1) that streams directly from it, and a far standby (s2) that streams through
proxy.py with FAR_MS of one-way delay. s1 is the synchronous standby, so a
session that sets synchronous_commit = remote_apply waits for s1 to replay its
commit; every other session uses synchronous_commit = local (asynchronous).
The trial then runs four experiments and prints one JSON line per measurement:

  lag       visibility lag: a probe row is updated every 20 ms on the primary;
            one thread per standby polls the row and records when each new
            value first appears. Lag = first time seen - time the commit
            returned. Idle, then with pgbench -N load on the primary.
  ryw       read your writes: update a row on the primary, then read it at a
            standby at once. Variants: async read at s1 and at s2; remote_apply
            read at s1; async + wait until the standby's replay LSN reaches the
            LSN the primary reported after the commit ("lsn"). Idle and loaded.
  mono      monotonic reads: a writer increments a counter every 1 ms; a reader
            sends each read to s1 or s2 at random ("random"), always to one
            standby ("sticky"), or at random but first waits until the standby
            has replayed as far as any earlier read's standby had ("floor").
  conflict  a REPEATABLE READ transaction on s1 holds a snapshot while the
            primary deletes and vacuums the rows it can see; replay on s1 stops
            for max_standby_streaming_delay and then cancels the query. Probe lag
            on s1 is recorded throughout. Also with hot_standby_feedback = on.

PostgreSQL refuses to run as root; run as an unprivileged user (see run.sh).
Usage: python lagexp.py TRIAL_ID BASE_DIR > results/trial-N.jsonl
"""
import json, os, random, shutil, signal, statistics, subprocess, sys, threading, time

import psycopg

PGBIN = "/usr/lib/postgresql/16/bin"
HERE = os.path.dirname(os.path.abspath(__file__))
FAR_MS = 10          # one-way delay of the far standby's replication link
STANDBY_DELAY = "5s"  # max_standby_streaming_delay (PostgreSQL's default is 30s)
TRIAL = int(sys.argv[1])
BASE = os.path.abspath(sys.argv[2])
SOCK = {"p": f"{BASE}/sp", "s1": f"{BASE}/ss1", "s2": f"{BASE}/ss2", "x": f"{BASE}/sx"}
DATA = {"p": f"{BASE}/p", "s1": f"{BASE}/s1", "s2": f"{BASE}/s2"}
PORT = {"p": 5432, "s1": 5433, "s2": 5434}
now = time.perf_counter


def emit(**kw):
    kw["trial"] = TRIAL
    print(json.dumps(kw), flush=True)


def pg(name, *args, **kw):
    return subprocess.run([f"{PGBIN}/{name}", *args], check=True, capture_output=True, text=True, **kw)


def dsn(node, **opts):
    s = f"host={SOCK[node]} port={PORT[node]} dbname=postgres user=postgres"
    if opts:
        s += " options='" + " ".join(f"-c {k}={v}" for k, v in opts.items()) + "'"
    return s


def connect(node, **opts):
    return psycopg.connect(dsn(node, **opts), autocommit=True)


COMMON = f"""
listen_addresses = ''
max_connections = 60
shared_buffers = 128MB
wal_level = replica
max_wal_senders = 6
wal_keep_size = 512MB
hot_standby = on
fsync = on
max_standby_streaming_delay = {STANDBY_DELAY}
log_min_messages = warning
logging_collector = off
"""

proxy = None


def start(node):
    pg("pg_ctl", "-D", DATA[node], "-l", f"{BASE}/{node}.log", "-w", "start")


def build():
    global proxy
    teardown()
    shutil.rmtree(BASE, ignore_errors=True)
    for d in SOCK.values():
        os.makedirs(d)
    pg("initdb", "-D", DATA["p"], "-U", "postgres", "--auth=trust", "-N")
    with open(f"{DATA['p']}/postgresql.conf", "a") as f:
        f.write(COMMON + f"port = {PORT['p']}\nunix_socket_directories = '{SOCK['p']}'\n"
                "synchronous_standby_names = 's1'\nsynchronous_commit = local\n")
    with open(f"{DATA['p']}/pg_hba.conf", "a") as f:
        f.write("local replication all trust\n")
    start("p")
    with connect("p") as c:
        c.execute("create table probe (id int primary key, v bigint not null)")
        c.execute("insert into probe values (1, 0), (2, 0), (3, 0)")
        c.execute("create table junk (id int primary key, pad text)")
        c.execute("insert into junk select g, repeat('x', 100) from generate_series(1, 20000) g")
    pg("pgbench", "-i", "-s", "5", "-q", "-h", SOCK["p"], "-p", str(PORT["p"]), "-U", "postgres", "postgres")
    proxy = subprocess.Popen([sys.executable, "-I", f"{HERE}/proxy.py", f"{SOCK['x']}/.s.PGSQL.5432",
                              f"{SOCK['p']}/.s.PGSQL.5432", str(FAR_MS)])
    for _ in range(300):
        if os.path.exists(f"{SOCK['x']}/.s.PGSQL.5432"):
            break
        time.sleep(0.01)
    for node, host in (("s1", SOCK["p"]), ("s2", SOCK["x"])):
        pg("pg_basebackup", "-D", DATA[node], "-R", "-X", "stream", "-c", "fast",
           "-d", f"host={host} port=5432 user=postgres application_name={node}")
        with open(f"{DATA[node]}/postgresql.conf", "a") as f:
            f.write(f"port = {PORT[node]}\nunix_socket_directories = '{SOCK[node]}'\n")
        start(node)
    with connect("p") as c:
        for _ in range(500):
            n = c.execute("select count(*) from pg_stat_replication where state = 'streaming'").fetchone()[0]
            if n == 2:
                break
            time.sleep(0.02)
        rows = c.execute("select application_name, sync_state from pg_stat_replication order by 1").fetchall()
    emit(kind="cluster", standbys=rows, version=pg("postgres", "--version").stdout.strip(),
         psycopg=psycopg.__version__, python=sys.version.split()[0], far_ms=FAR_MS)


def teardown():
    global proxy
    if proxy is not None:
        proxy.kill()
        proxy.wait()
        proxy = None
    for node in ("s2", "s1", "p"):
        if os.path.exists(f"{DATA[node]}/postmaster.pid"):
            subprocess.run([f"{PGBIN}/pg_ctl", "-D", DATA[node], "-m", "immediate", "-w", "stop"], capture_output=True)


class Load:
    """pgbench -N (simple update), 4 clients, against the primary, asynchronous commits."""

    def __init__(self, clients=4):
        env = dict(os.environ, PGOPTIONS="-c synchronous_commit=local")
        self.p = subprocess.Popen([f"{PGBIN}/pgbench", "-N", "-c", str(clients), "-j", "2", "-T", "600", "-P", "1",
                                   "-h", SOCK["p"], "-p", str(PORT["p"]), "-U", "postgres", "postgres"],
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, env=env)
        time.sleep(2.0)  # warm up

    def stop(self):
        self.p.send_signal(signal.SIGINT)
        out, err = self.p.communicate()
        # pgbench prints no summary when interrupted; average its per-second
        # progress lines after the warm-up instead.
        rates = [float(line.split(",")[1].split()[0]) for line in (out + err).splitlines()
                 if line.startswith("progress:")]
        return round(statistics.mean(rates[2:]), 1) if len(rates) > 2 else None


def wait_caught_up():
    with connect("p") as c:
        target = c.execute("select pg_current_wal_lsn()").fetchone()[0]
    for node in ("s1", "s2"):
        with connect(node) as c:
            while c.execute("select pg_last_wal_replay_lsn() >= %s::pg_lsn", (target,)).fetchone()[0] is not True:
                time.sleep(0.005)


def stat(xs):
    xs = sorted(xs)
    q = lambda p: xs[min(len(xs) - 1, int(p * len(xs)))]
    return {"n": len(xs), "median": statistics.median(xs), "p90": q(0.90), "p99": q(0.99), "max": xs[-1]}


# ---------------------------------------------------------------- lag
def poller(node, row, stop, seen):
    """Record the first time each value of the probe row is seen at a standby."""
    with connect(node) as c:
        last = None
        while not stop.is_set():
            v = c.execute("select v from probe where id = %s", (row,)).fetchone()[0]
            if v != last:
                t = now()
                seen.setdefault(v, t)
                last = v
            time.sleep(0.0002)


def probe_lag(seconds, row=1, period=0.020):
    """Update the probe row every period s; return lag in ms per standby."""
    stop = threading.Event()
    seen = {"s1": {}, "s2": {}}
    ths = [threading.Thread(target=poller, args=(n, row, stop, seen[n])) for n in ("s1", "s2")]
    for t in ths:
        t.start()
    acks = {}
    with connect("p", synchronous_commit="local") as c:
        v0 = c.execute("select v from probe where id = %s", (row,)).fetchone()[0]
        n = v0
        t_end = now() + seconds
        while now() < t_end:
            n += 1
            c.execute("update probe set v = %s where id = %s", (n, row))
            acks[n] = now()
            time.sleep(period)
    time.sleep(1.0)
    stop.set()
    for t in ths:
        t.join()
    out = {}
    for node in ("s1", "s2"):
        lags = []
        s = seen[node]
        # A value may be skipped by the poller if the next one replaced it before a
        # poll; it became visible no later than the first later value seen.
        later = sorted(s)
        for v, ta in acks.items():
            ts = s.get(v)
            if ts is None:
                nxt = [w for w in later if w > v]
                if not nxt:
                    continue
                ts = s[nxt[0]]
            lags.append((ts - ta) * 1000.0)
        out[node] = lags
    return out


def exp_lag():
    for load in (False, True):
        ld = Load() if load else None
        lags = probe_lag(15.0)
        tps = ld.stop() if ld else None
        for node, xs in lags.items():
            emit(kind="lag", load=load, node=node, tps=tps, **stat(xs), samples=[round(x, 3) for x in xs])
        wait_caught_up()


# ---------------------------------------------------------------- ryw
def ryw_variant(variant, n=400):
    commit = "remote_apply" if variant == "remote_apply" else "local"
    node = "s2" if variant == "async_far" else "s1"
    stale = 0
    wlat, rlat, waits = [], [], []
    with connect("p", synchronous_commit=commit) as p, connect(node) as s:
        v = p.execute("select v from probe where id = 2").fetchone()[0]
        for _ in range(n):
            v += 1
            t0 = now()
            p.execute("update probe set v = %s where id = 2", (v,))
            if variant == "lsn":
                token = p.execute("select pg_current_wal_lsn()").fetchone()[0]
            t1 = now()
            polls = 0
            if variant == "lsn":
                while s.execute("select pg_last_wal_replay_lsn() >= %s::pg_lsn", (token,)).fetchone()[0] is not True:
                    polls += 1
                    time.sleep(0.0002)
            got = s.execute("select v from probe where id = 2").fetchone()[0]
            t2 = now()
            stale += got < v
            wlat.append((t1 - t0) * 1000.0)
            rlat.append((t2 - t1) * 1000.0)
            waits.append(polls)
            time.sleep(0.005 + random.random() * 0.010)
    return stale, wlat, rlat, waits


def exp_ryw():
    for load in (False, True):
        ld = Load() if load else None
        for variant in random.sample(["async_near", "async_far", "remote_apply", "lsn"], 4):
            stale, wlat, rlat, waits = ryw_variant(variant)
            emit(kind="ryw", load=load, variant=variant, n=len(wlat), stale=stale,
                 write_ms=stat(wlat), read_ms=stat(rlat), waited=sum(w > 0 for w in waits))
        tps = ld.stop() if ld else None
        emit(kind="ryw_load", load=load, tps=tps)
        wait_caught_up()


# ---------------------------------------------------------------- mono
def exp_mono(n=1500):
    stop = threading.Event()

    def writer():
        with connect("p", synchronous_commit="local") as c:
            v = c.execute("select v from probe where id = 3").fetchone()[0]
            while not stop.is_set():
                v += 1
                c.execute("update probe set v = %s where id = 3", (v,))
                time.sleep(0.001)

    w = threading.Thread(target=writer)
    w.start()
    time.sleep(0.5)
    conns = {node: connect(node) for node in ("s1", "s2")}
    try:
        for variant in random.sample(["random", "sticky", "floor"], 3):
            best, back, lat, waited = -1, 0, [], 0
            floor = "0/0"
            sticky = random.choice(["s1", "s2"])
            for _ in range(n):
                node = sticky if variant == "sticky" else random.choice(["s1", "s2"])
                c = conns[node]
                t0 = now()
                if variant == "floor":
                    first = True
                    while c.execute("select pg_last_wal_replay_lsn() >= %s::pg_lsn", (floor,)).fetchone()[0] is not True:
                        if first:
                            waited += 1
                            first = False
                        time.sleep(0.0002)
                # The replay LSN is read after the row, so it is at least the
                # position of the snapshot the row was read in.
                v, lsn = c.execute("select v, pg_last_wal_replay_lsn()::text from probe where id = 3").fetchone()
                lat.append((now() - t0) * 1000.0)
                if v < best:
                    back += 1
                best = max(best, v)
                if variant == "floor":
                    with conns["s1"].cursor() as cur:
                        floor = cur.execute("select greatest(%s::pg_lsn, %s::pg_lsn)::text", (floor, lsn)).fetchone()[0]
                time.sleep(0.002 + random.random() * 0.004)
            emit(kind="mono", variant=variant, n=n, backward=back, waited=waited, read_ms=stat(lat),
                 sticky=sticky if variant == "sticky" else None)
    finally:
        stop.set()
        w.join()
        for c in conns.values():
            c.close()
    wait_caught_up()


# ---------------------------------------------------------------- conflict
def exp_conflict(feedback):
    with connect("s1") as c:
        c.execute(f"alter system set hot_standby_feedback = {'on' if feedback else 'off'}")
        c.execute("select pg_reload_conf()")
    time.sleep(1.0)
    with connect("p") as c:
        c.execute("insert into junk select g, repeat('x', 100) from generate_series(1, 20000) g on conflict do nothing")
    wait_caught_up()
    holder = psycopg.connect(dsn("s1"))
    holder.execute("begin isolation level repeatable read")
    holder.execute("select count(*) from junk").fetchone()
    err = {}

    def hold():
        t0 = now()
        try:
            while now() - t0 < 12.0:
                holder.execute("select count(*) from junk").fetchone()
                time.sleep(0.05)
            holder.execute("commit")
            err["result"] = "held 12 s"
        except psycopg.Error as e:
            err["result"] = type(e).__name__ + ": " + str(e).splitlines()[0]
            err["after_s"] = round(now() - t0, 2)

    h = threading.Thread(target=hold)
    h.start()
    time.sleep(0.3)
    with connect("p") as c:
        c.execute("delete from junk")
        c.execute("vacuum junk")
    lags = probe_lag(9.0)
    h.join()
    holder.close()
    emit(kind="conflict", feedback=feedback, holder=err, s1=stat(lags["s1"]), s2=stat(lags["s2"]),
         s1_samples=[round(x, 1) for x in lags["s1"]])
    wait_caught_up()


def main():
    random.seed(TRIAL)
    try:
        build()
        wait_caught_up()
        exp_lag()
        exp_ryw()
        exp_mono()
        for fb in (False, True):
            exp_conflict(fb)
    finally:
        teardown()


main()

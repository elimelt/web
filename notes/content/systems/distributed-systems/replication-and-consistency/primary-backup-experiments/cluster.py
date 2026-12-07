"""A two-node PostgreSQL streaming-replication cluster on Unix sockets.

The standby streams from the primary through proxy.py, which adds a fixed
one-way delay. Everything lives under BASE; no TCP ports are opened.
"""
import os, shutil, signal, subprocess, sys, time

PGBIN = "/usr/lib/postgresql/16/bin"
HERE = os.path.dirname(os.path.abspath(__file__))
BASE = os.environ.get("PB_BASE", os.path.join(HERE, "..", "run"))
BASE = os.path.abspath(BASE)
P, S = f"{BASE}/p", f"{BASE}/s"
SP, SS, SX = f"{BASE}/sp", f"{BASE}/ss", f"{BASE}/sx"
PY = sys.executable


def run(*args, **kw):
    return subprocess.run(args, check=True, capture_output=True, text=True, **kw)


def pg(name, *args):
    return run(f"{PGBIN}/{name}", *args)


def dsn(which):
    host, port = {"p": (SP, 5432), "s": (SS, 5433)}[which]
    return f"host={host} port={port} dbname=postgres user=postgres"


COMMON = """
listen_addresses = ''
max_connections = 50
shared_buffers = 128MB
wal_level = replica
max_wal_senders = 4
wal_keep_size = 256MB
hot_standby = on
fsync = on
log_min_messages = warning
logging_collector = off
"""


def init_primary():
    shutil.rmtree(BASE, ignore_errors=True)
    for d in (SP, SS, SX):
        os.makedirs(d)
    pg("initdb", "-D", P, "-U", "postgres", "--auth=trust", "-N")
    with open(f"{P}/postgresql.conf", "a") as f:
        f.write(COMMON + f"port = 5432\nunix_socket_directories = '{SP}'\n")
    with open(f"{P}/pg_hba.conf", "a") as f:
        f.write("local replication all trust\n")


def start(which):
    d = P if which == "p" else S
    pg("pg_ctl", "-D", d, "-l", f"{BASE}/{which}.log", "-w", "start")


def postmaster_pid(which):
    d = P if which == "p" else S
    with open(f"{d}/postmaster.pid") as f:
        return int(f.readline())


proxy_proc = None


def start_proxy(delay_ms):
    global proxy_proc
    proxy_proc = subprocess.Popen(
        [PY, "-I", f"{HERE}/proxy.py", f"{SX}/.s.PGSQL.5432", f"{SP}/.s.PGSQL.5432", str(delay_ms)]
    )
    for _ in range(200):
        if os.path.exists(f"{SX}/.s.PGSQL.5432"):
            return
        time.sleep(0.01)
    raise RuntimeError("proxy did not start")


def kill_proxy():
    global proxy_proc
    if proxy_proc is not None:
        proxy_proc.kill()
        proxy_proc.wait()
        proxy_proc = None


def make_standby():
    shutil.rmtree(S, ignore_errors=True)
    pg("pg_basebackup", "-D", S, "-R", "-X", "stream", "-c", "fast",
       "-d", f"host={SX} port=5432 user=postgres application_name=standby1")
    with open(f"{S}/postgresql.conf", "a") as f:
        f.write(f"port = 5433\nunix_socket_directories = '{SS}'\n")
    start("s")


def stop(which, mode="fast"):
    d = P if which == "p" else S
    if os.path.exists(f"{d}/postmaster.pid"):
        subprocess.run([f"{PGBIN}/pg_ctl", "-D", d, "-m", mode, "-w", "stop"], capture_output=True)


def children(pid):
    out = subprocess.run(["pgrep", "-P", str(pid)], capture_output=True, text=True).stdout.split()
    return [int(x) for x in out]


def signal_all(which, sig):
    """Send sig to the postmaster and all its children at once."""
    pm = postmaster_pid(which)
    pids = [pm] + children(pm)
    for p in pids:
        try:
            os.kill(p, sig)
        except ProcessLookupError:
            pass
    return pids


def teardown():
    kill_proxy()
    for w in ("p", "s"):
        d = P if w == "p" else S
        if os.path.exists(f"{d}/postmaster.pid"):
            try:
                signal_all(w, signal.SIGCONT)
            except Exception:
                pass
            stop(w, "immediate")

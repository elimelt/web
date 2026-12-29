"""What a position does and doesn't tell you, shown on real PostgreSQL servers.

Five things are checked, each with assertions, and four are printed as the
transcripts the note shows (positions-*.txt):

  session   session.py against a leader and two followers whose replay is
            paused and resumed: no read misses the session's own write or an
            earlier read, and without the position both happen
  sync      synchronous_commit = on returns while the follower, which has
            flushed the commit, can't show it yet; with no synchronous follower
            left to answer, a commit doesn't return
  ahead     while a commit waits for one follower, another shows its row and the
            leader doesn't, so a session must not turn to the leader for a read
  reuse     after a failover, new writes take the positions of lost ones, so
            a bare position is satisfied by a server that never had the write,
            and session.py returns a page without it
  formats   what one UPDATE looks like in the write-ahead log and decoded
            into rows (printed to positions-formats.txt)

Nothing here is a timing. Needs PostgreSQL 16 and no Python packages, and runs
as an unprivileged user:

    python3 positions.py /tmp/some-empty-dir OUTPUT_DIR
"""
import os
import re
import shutil
import subprocess
import sys
import time

from session import Session

BIN = os.environ.get("PGBIN", "/usr/lib/postgresql/16/bin")
BASE, OUT = map(os.path.abspath, sys.argv[1:3])
PORT = {"leader": 7461, "near": 7462, "far": 7463}


def run(*args, **kw):
    r = subprocess.run(args, capture_output=True, text=True, **kw)
    if r.returncode:
        sys.exit(f"{' '.join(args)}\n{r.stdout}{r.stderr}")
    return r.stdout


def pg(name, *args):
    return run(f"{BIN}/{name}", *args)


def machine(node, *how):
    """A function that runs one SQL text on a server and returns its rows."""
    def sql(text):
        return run(f"{BIN}/psql", "-XAt", *(how or ["-q"]), "-v", "ON_ERROR_STOP=1", "-h", BASE,
                   "-p", str(PORT[node]), "-U", "postgres", "-c", text).splitlines()
    return sql


def start(node):
    pg("pg_ctl", "-D", f"{BASE}/{node}", "-l", f"{BASE}/{node}.log", "-w", "start")


def stop(node, mode="fast"):
    subprocess.run([f"{BIN}/pg_ctl", "-D", f"{BASE}/{node}", "-m", mode, "-w", "stop"], capture_output=True)


def build():
    shutil.rmtree(BASE, ignore_errors=True)
    os.makedirs(BASE, mode=0o700)
    pg("initdb", "-D", f"{BASE}/leader", "-U", "postgres", "--auth=trust", "-N")
    with open(f"{BASE}/leader/postgresql.conf", "a") as f:
        f.write(f"""
listen_addresses = ''
unix_socket_directories = '{BASE}'
port = {PORT['leader']}
shared_buffers = 16MB
max_connections = 20
wal_level = logical
wal_keep_size = 64MB
autovacuum = off
checkpoint_timeout = 1h
synchronous_commit = local
""")
    start("leader")
    for node in ("near", "far"):
        pg("pg_basebackup", "-D", f"{BASE}/{node}", "-R", "-X", "stream", "-c", "fast",
           "-d", f"host={BASE} port={PORT['leader']} user=postgres application_name={node}")
        with open(f"{BASE}/{node}/postgresql.conf", "a") as f:
            f.write(f"port = {PORT[node]}\n")
        start(node)


def until(test, what, seconds=30):
    end = time.monotonic() + seconds
    while not test():
        if time.monotonic() > end:
            sys.exit(f"gave up waiting until {what}")
        time.sleep(0.01)


def pause(f):
    f("select pg_wal_replay_pause()")
    until(lambda: f("select pg_get_wal_replay_pause_state()")[0] == "paused", "replay paused")


def refuses(session, follower, sql):
    """True if the session gives up instead of showing an older page."""
    try:
        session.read(follower, sql)
    except TimeoutError:
        return True
    return False


def waited_for(leader, names, state, *nodes):
    leader(f"alter system set synchronous_standby_names = '{names}'")
    leader("select pg_reload_conf()")
    for n in nodes:
        until(lambda: leader(f"select sync_state from pg_stat_replication where application_name = '{n}'") == [state], f"{n} is {state}")


def begin(sql, commit):
    """Start a statement on the leader without waiting for its answer."""
    return subprocess.Popen([f"{BIN}/psql", "-XAt", "-h", BASE, "-p", str(PORT["leader"]), "-U", "postgres", "-c", sql],
                            env={**os.environ, "PGOPTIONS": f"-c synchronous_commit={commit}"},
                            stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)


def caught_up(leader, *followers):
    # Another process can add to the log, so compare with a position taken once.
    at = leader("select pg_current_wal_lsn()")[0]
    for f in followers:
        until(lambda: f(f"select pg_last_wal_replay_lsn() >= '{at}'")[0] == "t", "a follower caught up")


class Transcript:
    """Runs statements and keeps them with their answers, as psql would show them."""

    def __init__(self):
        self.lines = []

    def say(self, text):
        self.lines += [f"-- {text}"]

    def ask(self, name, sql, *how):
        """`sql` is one line or several; `how` are more options for psql."""
        rows = machine(name, "-F", "  ", *how)(sql)
        first, *rest = sql.splitlines()
        self.lines += [f"{name}> {first}", *(f"{' ' * len(name)}> {x}" for x in rest)]
        if "-x" in how:
            rows = [f"{k:<11}{v}" for k, v in (r.split("  ") for r in rows)]
        self.lines += [f"  {r}" for r in rows] or ["  (0 rows)"]
        return rows

    def save(self, name):
        with open(f"{OUT}/{name}", "w") as f:
            f.write("\n".join(self.lines) + "\n")


def session_check():
    leader, near, far = machine("leader"), machine("near"), machine("far")
    leader("create table thread (id int primary key, body text)")
    caught_up(leader, near, far)
    count = "select count(*) from thread"

    # Without a position: near and far both paused, the new row is on neither.
    for f in (near, far):
        pause(f)
    leader("insert into thread values (1, 'seen at the bakery')")
    assert near(count) == ["0"], "a plain read should miss the write"
    near("select pg_wal_replay_resume()")
    caught_up(leader, near)
    assert (near(count), far(count)) == (["1"], ["0"]), "a second read should go backwards"

    # With one: near answers and far, still paused, may not.
    s = Session(leader, patience=0.3)
    assert s.read(near, count) == ["1"] and s.seen > 0
    assert refuses(s, far, count)
    s.write("insert into thread values (2, 'going there now')")
    assert s.read(near, count) == ["2"] and refuses(s, far, count)
    far("select pg_wal_replay_resume()")
    caught_up(leader, far)
    assert s.read(far, count) == ["2"]
    print("session: ok")


def sync_check():
    leader, near, far = machine("leader"), machine("near"), machine("far")
    waited_for(leader, "near", "sync", "near")
    caught_up(leader, near, far)
    # Replay is stopped by hand; a long query on the follower stops it the same way.
    pause(near)
    t = Transcript()
    t.say("near is synchronous; its replay is paused by hand")
    leader("alter database postgres set synchronous_commit = on")
    t.ask("leader", "insert into thread values (3, 'found her');")
    assert t.ask("near", "select body from thread where id = 3;") == []
    row = t.ask("leader", "select flush_lsn, replay_lsn\nfrom pg_stat_replication\nwhere application_name = 'near';", "-x")
    at = dict(r.split() for r in row)
    lsn = lambda x: int(leader(f"select '{x}'::pg_lsn - '0/0'")[0])
    assert lsn(at["flush_lsn"]) > lsn(at["replay_lsn"])
    t.save("positions-sync.txt")
    ahead(leader, near, far)

    # One of two is enough, and either will do. With neither, a commit doesn't return.
    waited_for(leader, "ANY 1 (near, far)", "quorum", "near", "far")
    stop("near")
    leader("insert into thread values (6, 'far answered for near')")
    stop("far")
    p = begin("insert into thread values (7, 'who answers?')", "on")
    until(lambda: leader("select count(*) from pg_stat_activity where wait_event = 'SyncRep'") == ["1"], "a commit waits")
    time.sleep(2)
    assert p.poll() is None, "it should still wait"
    start("near")
    assert p.communicate(timeout=30)[0].strip() == "INSERT 0 1"
    start("far")

    # Flushed is enough to survive: a paused follower replays the rest when promoted.
    waited_for(leader, "far", "sync", "far")
    caught_up(leader, far)
    pause(far)
    leader("insert into thread values (8, 'she is home')")
    assert far("select body from thread where id = 8") == []
    far("select pg_promote()")
    assert far("select body from thread where id = 8") == ["she is home"]
    print("sync: ok")


def ahead(leader, near, far):
    """near is synchronous and its replay is paused; far is neither."""
    one = "select body from thread where id = 4;"
    ids = "select string_agg(id::text, ',' order by id) from thread where id > 3"
    s = Session(leader, patience=0.3)
    t = Transcript()
    t.say("near is still paused; now the commit waits for its replay")
    t.say("(synchronous_commit = remote_apply)")
    sql = "insert into thread values (4, 'she is home');"
    p = begin(sql, "remote_apply")
    t.lines += [f"leader> {sql}", "  (no answer yet)"]
    until(lambda: far(one) != [], "far shows the row")
    assert t.ask("far", one) == ["she is home"]
    assert t.ask("leader", one) == []
    assert p.poll() is None, "the commit should still be waiting"
    t.save("positions-ahead.txt")

    # A session that saw it on far must not be sent to the leader, whose log is far enough.
    assert s.read(far, one) == ["she is home"]
    assert int(leader("select pg_current_wal_lsn() - '0/0'")[0]) >= s.seen and leader(one) == []
    assert refuses(s, near, one)
    # A later commit that doesn't wait is shown first: the leader never held 4 without 5.
    assert far(ids) == ["4"]
    begin("insert into thread values (5, 'thank you all')", "local").wait()
    assert leader(ids) == ["5"]
    near("select pg_wal_replay_resume()")
    assert p.communicate(timeout=30)[0].strip() == "INSERT 0 1"
    assert leader(ids) == ["4,5"]
    print("ahead: ok")


def formats_check():
    leader = machine("leader")
    leader("create table cats (id int primary key, name text, seen time)")
    leader("insert into cats values (7, 'Misty', null)")
    leader("select pg_create_logical_replication_slot('rows', 'test_decoding')")
    leader("checkpoint")  # so that the next change carries a full copy of its page
    leader("update cats set seen = now() where id = 7")
    a = leader("select pg_current_wal_lsn()")[0]
    leader("update cats set seen = now() where id = 7")
    b = leader("select pg_current_wal_lsn()")[0]
    rows = leader("select data from pg_logical_slot_get_changes('rows', null, null)")
    leader("select pg_drop_replication_slot('rows')")
    wal = pg("pg_waldump", "-p", f"{BASE}/leader/pg_wal", "-s", a, "-e", b, "-b")
    heap = re.search(r"rmgr: Heap .*desc: (\w+).*old_off: (\d+).*new_off: (\d+)", wal)
    block = re.search(r"blkref #0: (.*)", wal).group(1)
    commit = re.search(r"rmgr: Transaction .*desc: (COMMIT)", wal).group(1)
    row = next(x for x in rows[::-1] if x.startswith("table"))
    cols = re.search(r"UPDATE: (id\S+) (name\S+) (seen.*)", row).groups()
    with open(f"{OUT}/positions-formats.txt", "w") as f:
        f.write(f"""-- the statement
  update cats set seen = now() where id = 7;
-- the write-ahead log, from pg_waldump
  {heap[1]} old_off: {heap[2]}, new_off: {heap[3]}
    {block}
  {commit}
-- the same change as a row, from test_decoding
  table public.cats: UPDATE:
""" + "".join(f"    {c}\n" for c in cols) + "  COMMIT\n")
    print("formats: ok")


def reuse_check():
    leader, near, far = machine("leader"), machine("near"), machine("far")
    leader("create table msg (n int primary key, body text)")
    leader("insert into msg values (1, 'red collar?')")
    caught_up(leader, near, far)
    # Both followers are cut off, so the last insert is confirmed and never sent.
    for f in (far, near):
        f("alter system set primary_conninfo = ''")
        f("select pg_reload_conf()")
        until(lambda: f("select count(*) from pg_stat_wal_receiver") == ["0"], "a follower is cut off")
    s = Session(leader, patience=0.3)
    t = Transcript()
    t.say("near and far have lost their connection to the leader")
    t.ask("leader", "insert into msg values (2, 'in our garden!');")
    token = t.ask("leader", "select pg_current_wal_lsn();")[0]
    assert s.write("select * from msg") == ["1|red collar?", "2|in our garden!"]
    stop("leader", "immediate")
    t.say("the leader dies, near is promoted, and far follows near")
    near("select pg_promote()")
    until(lambda: near("select pg_is_in_recovery()") == ["f"], "near leads")
    far(f"alter system set primary_conninfo = 'host={BASE} port={PORT['near']} user=postgres application_name=far'")
    far("select pg_reload_conf()")
    until(lambda: far("select count(*) from pg_stat_wal_receiver where status = 'streaming'") == ["1"], "far follows near")
    caught_up(near, far)
    passes = f"select pg_last_wal_replay_lsn() >= '{token}';"
    assert t.ask("far", passes) == ["f"] and refuses(s, far, "select * from msg")
    n = 2
    while far(passes) != ["t"]:
        near(f"insert into msg values ({n}, 'any news?')")
        caught_up(near, far)
        n += 1
        assert n < 1000
    t.say(f"near takes {n - 2} new message{'s' if n != 3 else ''}, and far applies {'them' if n != 3 else 'it'}")
    assert t.ask("far", passes) == ["t"]
    got = t.ask("far", "select * from msg;")
    assert got == ["1  red collar?"] + [f"{i}  any news?" for i in range(2, n)], got
    assert s.read(far, "select count(*) from msg where body = 'in our garden!'") == ["0"], "session.py is let through"
    hist = [x for x in open(f"{BASE}/near/pg_wal/00000002.history").read().split("\n") if x]
    assert len(hist) == 1
    timeline, end, _ = hist[0].split("\t")
    t.say("from near's history file: a timeline and where it ended")
    t.lines += [f"  {timeline}  {end}"]
    assert near(f"select '{token}'::pg_lsn > '{end}'::pg_lsn") == ["t"], "the token lies past the end of timeline 1"
    t.save("positions-reuse.txt")
    print("reuse: ok", {"token": token, "switch": end, "inserts": n - 2})


def main():
    try:
        build()
        print(run(f"{BIN}/postgres", "--version").strip())
        session_check()
        formats_check()
        sync_check()
        # sync_check promoted far, so the failover gets a new cluster.
        for node in PORT:
            stop(node, "immediate")
        build()
        reuse_check()
    finally:
        for node in ("far", "near", "leader"):
            stop(node, "immediate")


main()

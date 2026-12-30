"""Records which commits wait for a standby that can't answer.

    PB_BASE=/some/empty/dir python settings.py > results/settings.txt

Builds the two servers of cluster.py and cuts the link between them, then
commits on the old primary: with synchronous_standby_names empty, as it is by
default, and with the standby named. A commit counts as waiting if it is still
in the SyncRep wait after two seconds. Then statement_timeout is set, for a
plain insert and for a COMMIT inside a DO block, and the standby is promoted.
Run as an unprivileged user.
"""
import os, subprocess, time
import cluster as c
from cancelled_commit import ask, psql, until

WAITING = "select count(*) from pg_stat_activity where wait_event = 'SyncRep'"


def commit(what, sql, seconds=2, options=""):
    """Runs sql on the old primary and prints what the client has been told after so many seconds."""
    child = subprocess.Popen(psql("p", sql), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env={**os.environ, "PGOPTIONS": options})
    try:
        said = child.communicate(timeout=seconds)[0].strip().split("\n")
        print(f"{what}: {' / '.join(line.strip() for line in said)}")
    except subprocess.TimeoutExpired:
        assert int(ask("p", WAITING).split("\n")[2]) == 1
        print(f"{what}: still waiting after {seconds} s")
        ask("p", "select pg_cancel_backend(pid) from pg_stat_activity where wait_event = 'SyncRep'")
        child.communicate(timeout=30)


def main():
    c.teardown()
    c.init_primary()
    c.start("p")
    c.start_proxy(0)
    c.make_standby()
    ask("p", "create table t(id int primary key)")
    until("s", "select count(*) from pg_tables where tablename = 't'", "1")
    for name in ("synchronous_commit", "synchronous_standby_names"):
        print(f"{name} by default: '{ask('p', f'show {name}').split(chr(10))[2].strip()}'")
    c.kill_proxy()
    commit("insert 1, defaults", "insert into t values (1)")

    ask("p", "alter system set synchronous_standby_names = 'standby1'")
    ask("p", "select pg_reload_conf()")
    until("p", "show synchronous_standby_names", "standby1")
    time.sleep(1)  # the checkpointer has to take the setting up too
    commit("insert 2, standby named", "insert into t values (2)")
    commit("select, standby named", "select count(*) from t")

    limit = "-c statement_timeout=500"
    commit("insert 3, statement_timeout 500 ms", "insert into t values (3)", options=limit)
    commit("commit in a DO block, statement_timeout 500 ms", "do $$ begin insert into t values (4); commit; end $$", options=limit)

    c.pg("pg_ctl", "-D", c.S, "-w", "promote")
    until("s", "select pg_is_in_recovery()", "f")
    for which, name in (("p", "old"), ("s", "new")):
        print(f"rows on the {name} primary: {ask(which, 'select count(*) from t').split(chr(10))[2].strip()}")
    c.teardown()


if __name__ == "__main__":
    main()

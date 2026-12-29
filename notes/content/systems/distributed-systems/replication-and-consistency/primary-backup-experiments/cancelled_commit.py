"""Records what a client of a cut-off primary sees when it cancels a commit.

    PB_BASE=/some/empty/dir python cancelled_commit.py > results/cancelled_commit.txt

Builds the two servers of cluster.py, cuts the replication link, promotes the
standby, and types into psql on both. Ctrl-C is a SIGINT to psql, sent once the
backend reports that it is waiting for the standby. Long lines are wrapped. Run
as an unprivileged user.
"""
import re, signal, subprocess, sys, textwrap, time
import cluster as c

LAST = "10"  # the row the old primary will acknowledge alone


def psql(which, sql):
    host, port = {"p": (c.SP, "5432"), "s": (c.SS, "5433")}[which]
    return [f"{c.PGBIN}/psql", "-X", "-h", host, "-p", port, "-U", "postgres", "-d", "postgres", "-c", sql]


def ask(which, sql):
    return subprocess.run(psql(which, sql), capture_output=True, text=True, check=True).stdout


def until(which, sql, want):
    for _ in range(600):
        if want in ask(which, sql):
            return
        time.sleep(0.05)
    raise RuntimeError(f"never saw {want!r} from {sql!r}")


def main():
    c.teardown()
    c.init_primary()
    c.start("p")
    c.start_proxy(0)
    c.make_standby()
    ask("p", "create table orders(id int primary key)")
    ask("p", "alter system set synchronous_standby_names = 'standby1'")
    ask("p", "select pg_reload_conf()")
    until("p", "select sync_state from pg_stat_replication", "sync")
    ask("p", "insert into orders select generate_series(1, 9)")
    until("s", "select count(*) from orders", "9")

    c.kill_proxy()                      # S1 and S2 can't reach each other
    c.pg("pg_ctl", "-D", c.S, "-w", "promote")
    until("s", "select pg_is_in_recovery()", "f")

    sql = f"insert into orders values ({LAST})"
    child = subprocess.Popen(psql("p", sql), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    until("p", "select wait_event from pg_stat_activity where query like 'insert%'", "SyncRep")
    child.send_signal(signal.SIGINT)
    said = child.communicate(timeout=30)[0].strip()

    print(ask("p", "show server_version").split("\n")[2].strip(), file=sys.stderr)
    print(f"s1=> {sql};\n^C", end="")
    for line in said.split("\n"):
        print(textwrap.fill(line, 58, subsequent_indent=" " * 10))
    for which, name in (("p", "s1"), ("s", "s2")):
        got = int(re.search(r"\n\s*(\d+)\n", ask(which, "select max(id) from orders"))[1])
        print(f"{name}=> select max(id) from orders;\n{got}")
    c.teardown()


if __name__ == "__main__":
    main()

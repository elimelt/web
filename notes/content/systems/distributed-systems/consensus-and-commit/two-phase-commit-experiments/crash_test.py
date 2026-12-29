"""Kill move.py after each line of move(), on two real PostgreSQL servers,
and record what three kinds of repair leave behind.

For every line of move(), with and without killing both servers as well:
  recover   run recover()
  commit    type COMMIT PREPARED at Elko by hand, then run recover()
  rollback  type ROLLBACK PREPARED at Elko by hand, then run recover()
Then once more with nobody killed and an Elko that says no: a deferred
constraint there fails, which PREPARE TRANSACTION has to notice.
And once with transactions of other programs prepared at Elko, in the same
database and in another one, which recover() has to leave alone.

Starts two throwaway clusters under --dir (run as root, it uses the
postgres account for them) and removes them. Writes crashes.json and
prints crashes.txt. The program and the servers are killed; the power is
not cut, so this does not test fsync.

Run:  python3 crash_test.py > crashes.txt
"""
import argparse
import inspect
import json
import os
import pathlib
import shutil
import signal
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
START = {"reno": 60, "elko": 40}
CRATES = 12


def child(line):
    """Run move() and die the moment `line` of it has finished."""
    import move as program

    code = program.move.__code__
    ran = False

    def trace(frame, event, _):
        nonlocal ran
        if frame.f_code is not code:
            return None
        if ran and event in ("line", "return"):
            os._exit(9)
        ran = event == "line" and frame.f_lineno == line
        return trace

    sys.settrace(trace)
    program.move("move-7", CRATES)
    sys.exit("move() finished without dying")


class Cluster:
    def __init__(self, name, port, root, bindir, user):
        self.name, self.port, self.bin, self.user = name, port, bindir, user
        self.data = root / name
        self.dsn = f"host=127.0.0.1 port={port} user=postgres dbname=postgres"
        self.run("initdb", "-D", self.data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-instructions")
        with open(self.data / "postgresql.conf", "a") as f:
            f.write(f"port={port}\nlisten_addresses='127.0.0.1'\nunix_socket_directories=''\n"
                    "max_prepared_transactions=4\nshared_buffers=16MB\nmax_connections=20\n")
        self.start()
        self.sql("CREATE TABLE stock (crates int)")

    def run(self, tool, *args):
        subprocess.run([f"{self.bin}/{tool}", *map(str, args)], check=True, user=self.user,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd="/")

    def start(self):
        self.run("pg_ctl", "-D", self.data, "-w", "-l", self.data / "log", "start")

    def stop(self):
        self.run("pg_ctl", "-D", self.data, "-w", "-m", "fast", "stop")

    def kill(self):
        """kill -9 for the postmaster and every process it started."""
        top = int((self.data / "postmaster.pid").read_text().split()[0])
        kids = pathlib.Path(f"/proc/{top}/task/{top}/children").read_text().split()
        for pid in [top, *map(int, kids)]:
            os.kill(pid, signal.SIGKILL)
        for pid in [top, *map(int, kids)]:
            while pathlib.Path(f"/proc/{pid}/stat").exists() and " Z " not in pathlib.Path(f"/proc/{pid}/stat").read_text():
                time.sleep(0.02)
        (self.data / "postmaster.pid").unlink(missing_ok=True)

    def sql(self, text):
        import psycopg

        with psycopg.connect(self.dsn, autocommit=True) as c:
            cur = c.execute(text)
            return cur.fetchall() if cur.description else None

    def crates(self):
        return self.sql("SELECT crates FROM stock")[0][0]

    def prepared(self):
        return [r[0] for r in self.sql("SELECT gid FROM pg_prepared_xacts")]

    def settle(self):
        """Wait until the dead program's connection is gone."""
        while self.sql("SELECT count(*) FROM pg_stat_activity WHERE backend_type = 'client backend'")[0][0] > 1:
            time.sleep(0.02)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--line", type=int)
    ap.add_argument("--dir", default="/tmp/two-phase-commit-pg")
    ap.add_argument("--bin", default="/usr/lib/postgresql/16/bin")
    ap.add_argument("--port", type=int, default=5711)
    args = ap.parse_args()
    if args.line:
        return child(args.line)

    import psycopg

    root = pathlib.Path(args.dir)
    shutil.rmtree(root, ignore_errors=True)
    root.mkdir(parents=True)
    user = None
    if os.getuid() == 0:
        user = "postgres"
        shutil.chown(root, user)
    decided = root / "decided"
    reno = Cluster("reno", args.port, root, args.bin, user)
    elko = Cluster("elko", args.port + 1, root, args.bin, user)
    os.environ |= {"RENO": reno.dsn, "ELKO": elko.dsn, "DECIDED": str(decided)}

    source = (HERE / "move.py").read_text().splitlines()
    first = next(i for i, s in enumerate(source, 1) if s.startswith("def move("))
    last = next(i for i, s in enumerate(source, 1) if s.startswith("def force("))
    lines = [i for i in range(first + 1, last) if source[i - 1].strip()]

    out = []
    try:
        for line in lines:
            for servers_die in (False, True):
                row = {"line": line, "code": source[line - 1].strip(), "servers_killed": servers_die}
                for repair in ("recover", "commit", "rollback"):
                    decided.write_text("")
                    for c in (reno, elko):
                        assert c.prepared() == []
                        c.sql(f"TRUNCATE stock; INSERT INTO stock VALUES ({START[c.name]})")
                    died = subprocess.run([sys.executable, __file__, "--line", str(line)], cwd=HERE)
                    assert died.returncode == 9, died
                    for c in (reno, elko):
                        if servers_die:
                            c.kill()
                            c.start()
                        c.settle()
                    seen = {c.name: {"prepared": c.prepared() == ["move-7"], "crates": c.crates()} for c in (reno, elko)}
                    seen["decided"] = decided.read_text().split() == ["move-7"]
                    assert row.setdefault("found", seen) == seen
                    if repair != "recover" and seen["elko"]["prepared"]:
                        elko.sql(f"{repair.upper()} PREPARED 'move-7'")
                    subprocess.run([sys.executable, "-c", "import move; move.recover()"], cwd=HERE, check=True)
                    assert reno.prepared() == elko.prepared() == []
                    if repair == "recover" or seen["elko"]["prepared"]:
                        row[repair] = [reno.crates(), elko.crates()]
                out.append(row)

        # Elko refuses.
        decided.write_text("")
        for c in (reno, elko):
            c.sql(f"TRUNCATE stock; INSERT INTO stock VALUES ({START[c.name]})")
        elko.sql("CREATE FUNCTION full_up() RETURNS trigger LANGUAGE plpgsql AS "
                 "$$ BEGIN RAISE EXCEPTION 'no room'; END $$")
        elko.sql("CREATE CONSTRAINT TRIGGER room AFTER UPDATE ON stock DEFERRABLE INITIALLY DEFERRED "
                 "FOR EACH ROW EXECUTE FUNCTION full_up()")
        said_no = subprocess.run([sys.executable, "-c", "import move; move.move('move-7', 12)"], cwd=HERE,
                                 capture_output=True, text=True).stderr
        assert "no room" in said_no and "PREPARE TRANSACTION" in said_no, said_no
        assert reno.prepared() == ["move-7"] and elko.prepared() == []
        subprocess.run([sys.executable, "-c", "import move; move.recover()"], cwd=HERE, check=True)
        refused = [reno.crates(), elko.crates()]
        assert refused == [60, 40] and reno.prepared() == []

        # Somebody else's transactions.
        elko.sql("DROP TRIGGER room ON stock")
        elko.sql("CREATE DATABASE billing")
        for db, gid in ("postgres", "billing-10"), ("billing", "billing-9"):
            with psycopg.connect(elko.dsn.replace("dbname=postgres", f"dbname={db}"), autocommit=True) as c:
                for text in "BEGIN", "CREATE TABLE bill (n int)", f"PREPARE TRANSACTION '{gid}'":
                    c.execute(text)
        line = next(i for i in lines if "force(t)" in source[i - 1])
        assert subprocess.run([sys.executable, __file__, "--line", str(line)], cwd=HERE).returncode == 9
        for c in (reno, elko):
            c.settle()
        subprocess.run([sys.executable, "-c", "import move; move.recover()"], cwd=HERE, check=True)
        others = sorted(elko.prepared())
        assert others == ["billing-10", "billing-9"] and [reno.crates(), elko.crates()] == [48, 52]
    finally:
        reno.stop()
        elko.stop()
        shutil.rmtree(root)

    (HERE / "crashes.json").write_text(json.dumps(out, indent=1) + "\n")
    say = lambda x: "prepared" if x["prepared"] else str(x["crates"])
    print("Start: Reno 60, Elko 40. The move takes 12. Each cell is Reno + Elko = total after the repair.\n")
    print("| program died after | servers killed too | Reno | Elko | decided? | recover() | commit at Elko | roll back at Elko |")
    print("|---|---|---|---|---|---|---|---|")
    for r in out:
        f = r["found"]
        cell = lambda k: f"{r[k][0]} + {r[k][1]} = {sum(r[k])}" if k in r else "nothing prepared"
        print(f"| `{r['code']}` | {'yes' if r['servers_killed'] else 'no'} | {say(f['reno'])} | {say(f['elko'])} | "
              f"{'yes' if f['decided'] else 'no'} | {cell('recover')} | {cell('commit')} | {cell('rollback')} |")
    print(f"\nElko fails its PREPARE TRANSACTION ('no room'), recover(): {refused[0]} + {refused[1]} = {sum(refused)}")
    print(f"Two other programs had transactions prepared at Elko; after recover() they are still there: {', '.join(others)}")


if __name__ == "__main__":
    main()

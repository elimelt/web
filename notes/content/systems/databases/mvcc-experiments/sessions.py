"""Types SQL into several psql sessions in a fixed order and prints what each one answers.

    python3 sessions.py two_writers > two_writers.txt      (and overdraft, overdraft_serializable)

A line that is still running after half a second is waiting for a lock: the script marks it and goes on, and the answer
appears where it arrives. MVCC_PSQL holds the options that reach the server.
"""
import os
import queue
import subprocess
import sys
import threading

PSQL = ["psql", "-X", "-q", "-A", "-t", *os.environ.get("MVCC_PSQL", "-h localhost -p 5433 -U postgres").split(), "-d", "mvcc"]
TABLE = """drop table if exists account; create table account (name text primary key, balance int not null);
insert into account values ('checking', 60), ('savings', 60); set enable_seqscan = off;"""
BOTH = "select sum(balance) from account;"


class Session:
    def __init__(self, name):
        self.name, self.out = name, queue.Queue()
        self.p = subprocess.Popen(PSQL, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
        threading.Thread(target=lambda: [self.out.put(l.rstrip()) for l in self.p.stdout], daemon=True).start()
        self.send("\\set VERBOSITY terse", "set enable_seqscan = off;")
        self.answer()

    def send(self, *lines):
        self.p.stdin.write("\n".join([*lines, "\\echo ."]) + "\n")
        self.p.stdin.flush()

    def answer(self, wait=5.0):
        """Lines up to the marker, or None if nothing came back in time."""
        lines = []
        while True:
            try:
                l = self.out.get(timeout=wait)
            except queue.Empty:
                return None
            if l == ".":
                return lines
            lines.append(l)


def play(steps, level):
    s = {n: Session(n) for n in ["setup", *sorted({n for n, _ in steps})]}
    s["setup"].send(TABLE)
    s["setup"].answer()
    waiting, said = [], []

    def show(n, lines):
        for l in lines or []:
            said.append(f"{n}   {l}")

    for n, sql in steps:
        if sql == "begin;" and level:
            sql = f"begin isolation level {level};"
        said.append(f"{n}=> {sql}")
        s[n].send(sql)
        got = s[n].answer(0.5)
        if got is None:
            said.append(f"{n}   ...waits")
            waiting.append(n)
        else:
            show(n, got)
        for w in list(waiting):
            got = s[w].answer(0.3) if w != n else None
            if got is not None:
                show(w, got)
                waiting.remove(w)
    s["setup"].send(BOTH)
    said.append(f"-- afterwards the two accounts hold {s['setup'].answer()[0]}")
    for x in s.values():
        x.p.stdin.close()
        x.p.wait()
    return said


ADD = "update account\n     set balance = balance + 10\n     where name = 'checking';"
GET = "select balance from account where name = '{}';"
OUT = "update account\n     set balance = balance - 100\n     where name = '{}';"
OVERDRAFT = [("A", "begin;"), ("B", "begin;"), ("A", BOTH), ("B", BOTH), ("A", OUT.format("checking")), ("B", OUT.format("savings")), ("A", "commit;"), ("B", "commit;")]


def main():
    what = sys.argv[1]
    if what == "two_writers":
        steps = [("A", "begin;"), ("B", "begin;"), ("A", GET.format("checking")), ("B", GET.format("checking")), ("A", ADD), ("B", ADD), ("A", "commit;"), ("B", "rollback;")]
        print("\n".join(play(steps, "repeatable read")))
    elif what == "overdraft":
        print("\n".join(play(OVERDRAFT, "repeatable read")))
    elif what == "overdraft_serializable":
        print("\n".join(play(OVERDRAFT, "serializable")))


if __name__ == "__main__":
    main()

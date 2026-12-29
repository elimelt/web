"""Types SQL into several psql sessions in a fixed order and prints what each one answers.

    python3 sessions.py two_writers > two_writers.txt      (and overdraft, overdraft_serializable, chain, report)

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
PUT = "update account set balance = 1 where name = '{}';"
OVERDRAFT = [("A", "begin;"), ("B", "begin;"), ("A", BOTH), ("B", BOTH), ("A", OUT.format("checking")), ("B", OUT.format("savings")), ("A", "commit;"), ("B", "commit;")]
# T1 reads what T2 overwrites, and T2 reads what T3 overwrites
CHAIN = [("T1", "begin;"), ("T2", "begin;"), ("T3", "begin;"), ("T1", GET.format("checking")), ("T2", GET.format("savings")), ("T2", PUT.format("checking")), ("T3", PUT.format("savings"))]


def main():
    what = sys.argv[1]
    if what == "two_writers":
        steps = [("A", "begin;"), ("B", "begin;"), ("A", GET.format("checking")), ("B", GET.format("checking")), ("A", ADD), ("B", ADD), ("A", "commit;"), ("B", "rollback;")]
        print("\n".join(play(steps, "repeatable read")))
    elif what == "overdraft":
        print("\n".join(play(OVERDRAFT, "repeatable read")))
    elif what == "overdraft_serializable":
        print("\n".join(play(OVERDRAFT, "serializable")))
    elif what == "chain":  # every order of the three commits
        from itertools import permutations
        for order in permutations(["T1", "T2", "T3"]):
            said = play(CHAIN + [(t, "commit;") for t in order], "serializable")
            print("commit order", *order, "->", next((l for l in said if "ERROR" in l), "all commit"))
    elif what == "report":  # T2 withdraws, T3 deposits, T1 only reads, before or after the deposit commits
        for early in (True, False):
            start = [("T2", "begin;"), ("T2", BOTH), ("T3", "begin;"), ("T3", PUT.format("savings"))]
            read = [("T1", "begin;"), ("T1", BOTH), ("T1", "commit;")]
            done = [("T3", "commit;")]
            said = play(start + (read + done if early else done + read) + [("T2", PUT.format("checking")), ("T2", "commit;")], "serializable")
            print("report", "before" if early else "after", "the deposit commits ->", next((l for l in said if "ERROR" in l), "all commit"))


if __name__ == "__main__":
    main()

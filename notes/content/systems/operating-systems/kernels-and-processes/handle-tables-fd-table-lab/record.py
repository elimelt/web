"""Records descriptor numbers and file offsets for the FdTableLab figure.

Runs random sequences of open, dup, close, write, lseek, fork and exit in real
processes on Linux and, after every call, reads each process's descriptor
table from /proc/<pid>/fd and each offset from /proc/<pid>/fdinfo/<fd>.

Each process starts with descriptors 0, 1 and 2 on one open file description
(/dev/null opened once and duplicated, as a shell leaves a terminal), and
takes its commands from a pair of FIFOs held at descriptors 250 and 251, so
descriptors 0 to 99 belong to the calls under test.

Run:  python3 record.py > fixtures.json
"""

import errno
import json
import os
import platform
import random
import shutil
import sys
import tempfile

CMD, RES = 250, 251
FILES = ["a.txt", "b.txt"]


def high_open(path, flags, target):
    fd = os.open(path, flags)
    os.dup2(fd, target, inheritable=True)
    os.close(fd)


def serve(tmp, pid_id):
    high_open(f"{tmp}/cmd{pid_id}", os.O_RDONLY, CMD)
    high_open(f"{tmp}/res{pid_id}", os.O_WRONLY, RES)
    cmd = os.fdopen(CMD, "r", closefd=False)
    os.write(RES, b'"ready"\n')
    while True:
        line = cmd.readline()
        if not line:
            os._exit(0)
        op = json.loads(line)
        kind = op[0]
        try:
            if kind == "open":
                out = os.open(f"{tmp}/{op[1]}", os.O_RDWR)
            elif kind == "dup":
                out = os.dup(op[1])
            elif kind == "close":
                os.close(op[1])
                out = 0
            elif kind == "write":
                out = os.write(op[1], b"x" * op[2])
            elif kind == "lseek":
                out = os.lseek(op[1], op[2], os.SEEK_SET)
            elif kind == "fork":
                child_id = op[1]
                pid = os.fork()
                if pid == 0:
                    os.close(CMD)
                    os.close(RES)
                    serve(tmp, child_id)
                out = pid
            elif kind == "exit":
                os.write(RES, b"0\n")
                os._exit(0)
        except OSError as e:
            out = errno.errorcode[e.errno]
        os.write(RES, (json.dumps(out) + "\n").encode())


def table(pid):
    rows = []
    for name in sorted(os.listdir(f"/proc/{pid}/fd"), key=int):
        fd = int(name)
        if fd >= 100:
            continue
        target = os.path.basename(os.readlink(f"/proc/{pid}/fd/{fd}"))
        pos = None
        with open(f"/proc/{pid}/fdinfo/{fd}") as f:
            for line in f:
                if line.startswith("pos:"):
                    pos = int(line.split()[1])
        rows.append([fd, target, pos])
    return rows


class Proc:
    def __init__(self, tmp, ident, pid):
        self.ident, self.pid = ident, pid
        self.cmd = open(f"{tmp}/cmd{ident}", "w", buffering=1)
        self.res = open(f"{tmp}/res{ident}", "r")
        assert json.loads(self.res.readline()) == "ready"

    def call(self, op):
        self.cmd.write(json.dumps(op) + "\n")
        return json.loads(self.res.readline())


def trial(rng, tmp):
    for f in FILES:
        open(f"{tmp}/{f}", "w").close()
    ident = 0
    os.mkfifo(f"{tmp}/cmd0")
    os.mkfifo(f"{tmp}/res0")
    pid = os.fork()
    if pid == 0:
        null = os.open("/dev/null", os.O_RDWR)
        for fd in range(0, 3):
            if fd != null:
                os.dup2(null, fd)
        os.closerange(3, 1024)
        serve(tmp, 0)
    procs = {0: Proc(tmp, 0, pid)}
    steps = []
    for _ in range(rng.randint(6, 18)):
        p = rng.choice(sorted(procs))
        me = procs[p]
        fds = [row[0] for row in table(me.pid)]
        r = rng.random()
        if r < 0.25:
            op = ["open", rng.choice(FILES)]
        elif r < 0.38 and fds:
            op = ["dup", rng.choice(fds + [7])]
        elif r < 0.52:
            op = ["close", rng.choice(fds + [9])]
        elif r < 0.75:
            op = ["write", rng.choice([f for f in fds if f >= 3] or [3]), rng.choice([2, 6])]
        elif r < 0.82:
            op = ["lseek", rng.choice([f for f in fds if f >= 3] or [3]), 0]
        elif r < 0.94 and len(procs) < 3:
            ident += 1
            os.mkfifo(f"{tmp}/cmd{ident}")
            os.mkfifo(f"{tmp}/res{ident}")
            op = ["fork", ident]
        elif p != 0:
            op = ["exit"]
        else:
            op = ["open", rng.choice(FILES)]
        if op[0] == "fork":
            me.cmd.write(json.dumps(op) + "\n")
            child = Proc(tmp, ident, None)
            out = json.loads(me.res.readline())
            child.pid = out
            procs[ident] = child
            out = "child"
        elif op[0] == "exit":
            out = me.call(op)
            me.cmd.close()
            me.res.close()
            del procs[p]
            for _ in range(200):
                try:
                    if open(f"/proc/{me.pid}/stat").read().split()[2] == "Z" or not os.listdir(f"/proc/{me.pid}/fd"):
                        break
                except (FileNotFoundError, PermissionError):
                    break
        else:
            out = me.call(op)
        state = {str(k): table(v.pid) for k, v in procs.items()}
        sizes = {f: os.stat(f"{tmp}/{f}").st_size for f in FILES}
        steps.append({"proc": p, "op": op, "out": out, "state": state, "sizes": sizes})
    for k in sorted(procs, reverse=True):
        procs[k].cmd.close()
        procs[k].res.close()
    for name in os.listdir(tmp):
        os.unlink(f"{tmp}/{name}")
    try:
        while True:
            os.waitpid(-1, 0)
    except ChildProcessError:
        pass
    return steps


def main():
    rng = random.Random(461)
    tmp = tempfile.mkdtemp()
    try:
        trials = [trial(rng, tmp) for _ in range(150)]
    finally:
        shutil.rmtree(tmp)
    print(json.dumps({"kernel": platform.release(), "files": FILES, "trials": trials}, separators=(",", ":")))


if __name__ == "__main__":
    main()

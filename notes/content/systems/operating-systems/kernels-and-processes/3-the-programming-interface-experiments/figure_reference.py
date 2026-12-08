"""Independent replay of figure.json for the figure's tests.

  python3 figure_reference.py figure.json > figure_fixtures.json

For every step of every run, applies the system call to a model of the
processes, their descriptor tables and the pipe, and records the state after
it. Before each call it checks every descriptor annotation strace printed
(-y, the kernel's own view of what each descriptor referred to) against the
model, so a replay that drifts from what the kernel saw fails here.
"""
import json
import re
import sys

ANN = re.compile(r"(?<![\w\[])(-?\d+)<([^>]*)>")


def label(obj):
    kind, ident = obj
    return f"{ident}:{kind}" if kind in ("r", "w") else ident


def replay(run, init_fds):
    sh = run["shell_pid"]
    procs = {sh: {"prog": "?", "state": "live", "fds": {int(k): ("file", v) for k, v in init_fds.items()}, "parent": None}}
    pipes = {}
    files = {v: 0 for v in init_fds.values()}
    order = [sh]
    snaps = []

    def ends(pid_ident, kind):
        return sum(1 for p in procs.values() if p["state"] not in ("zombie", "reaped") for o in p["fds"].values() if o == (kind, pid_ident))

    for st in run["steps"]:
        pid, phase, text = st["pid"], st["phase"], st["text"]
        p = procs[pid]
        name = text.split("(", 1)[0]
        # check annotations on the arguments (before " = ") against the model
        args = text.split(" = ", 1)[0]
        if name not in ("pipe2", "execve"):
            for fd, obj in ANN.findall(args):
                fd = int(fd)
                have = p["fds"].get(fd)
                assert have is not None and have[1] == obj, (st, fd, obj, have)
        ret = text.rsplit(" = ", 1)[1] if " = " in text else None
        if name == "execve":
            p["prog"] = re.match(r'execve\("([^"]+)"', text)[1].rsplit("/", 1)[1]
        elif name == "pipe2":
            (r, rid), (w, wid) = re.findall(r"(\d+)<(pipe:\[\d+\])>", text)
            assert rid == wid
            pipes[rid] = 0
            p["fds"][int(r)] = ("r", rid)
            p["fds"][int(w)] = ("w", wid)
        elif name == "clone":
            child = int(ret)
            procs[child] = {"prog": p["prog"], "state": "live", "fds": dict(p["fds"]), "parent": pid}
            order.append(child)
        elif name == "close":
            fd = int(re.match(r"close\((-?\d+)", text)[1])
            if ret.startswith("0"):
                del p["fds"][fd]
            else:
                assert fd not in p["fds"]
        elif name == "dup2":
            old, new = map(int, re.match(r"dup2\((\d+)\D[^,]*, (\d+)", text).groups())
            p["fds"][new] = p["fds"][old]
        elif name == "write":
            fd = int(re.match(r"write\((\d+)", text)[1])
            n = int(ret)
            kind, ident = p["fds"][fd]
            if kind == "w":
                pipes[ident] += n
            else:
                files[ident] += n
        elif name == "read":
            fd = int(re.match(r"read\((\d+)", text)[1])
            kind, ident = p["fds"][fd]
            if phase == "begin":
                p["state"] = "blocked:read" if kind == "r" and pipes[ident] == 0 else "live"
            else:
                n = int(ret)
                assert kind == "r"
                if n == 0:
                    assert pipes[ident] == 0 and ends(ident, "w") == 0, st
                else:
                    assert n <= pipes[ident]
                pipes[ident] -= n
                p["state"] = "live"
        elif name == "wait4":
            if phase == "begin":
                p["state"] = "blocked:wait4"
            else:
                p["state"] = "live"
                got = int(ret.split()[0])
                if got > 0:
                    assert procs[got]["state"].startswith("zombie") and procs[got]["parent"] == pid
                    procs[got]["state"] = "reaped"
        elif name == "exit_group":
            code = int(re.match(r"exit_group\((\d+)", text)[1])
            p["fds"] = {}
            p["state"] = f"zombie:{code}"
        else:
            raise ValueError(text)
        snaps.append({
            "procs": [{"pid": q, "prog": procs[q]["prog"], "state": procs[q]["state"],
                       "fds": {str(fd): label(o) for fd, o in sorted(procs[q]["fds"].items())}} for q in order],
            "pipes": [{"id": i, "bytes": b, "readers": ends(i, "r"), "writers": ends(i, "w")} for i, b in pipes.items()],
            "files": dict(files),
        })
    return snaps


def main(path):
    data = json.load(open(path))
    out = {k: replay(r, data["init_fds"]) for k, r in data["runs"].items()}
    json.dump(out, sys.stdout, separators=(",", ":"))
    print()


if __name__ == "__main__":
    main(sys.argv[1])

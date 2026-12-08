"""Turn strace -f -ttt -y output of `sh -c 'ls /etc | wc -l'` into the
figure's data.

  python3 trace_to_json.py RUNDIR > figure.json

RUNDIR holds t1.txt ... tN.txt from record_trace.sh. Each run is classified by
whether wc's first read of the pipe began before ls's first write to it
("reader-first") or after ("writer-first"). The first run of each class, in
recording order, becomes a preset of the figure; the counts go in "summary".

For each kept system call the output gives the time in microseconds since the
shell's execve, the pid, a phase and the strace text with the unfinished and
resumed halves joined:
  call   a call shown at the time it began;
  begin  a read or wait4 that strace saw block (an "unfinished" line);
  end    the same call when it returned.
Kept: execve, clone, pipe2, dup2, wait4 and exit_group, plus close, read and
write on a pipe, on descriptors 0 to 2 or on a negative descriptor. Dropped:
the dynamic loader's and ls's own opens, reads and closes of libraries, locale
files and /etc, each closed before that process's next kept call (checked).
"""
import json
import re
import sys
from pathlib import Path

LINE = re.compile(r"^(\d+)\s+(\d+\.\d+)\s+(.*)$")
UNFINISHED = re.compile(r"^(\w+)\((.*) <unfinished \.\.\.>$")
RESUMED = re.compile(r"^<\.\.\. (\w+) resumed>(.*)$")
FD_ARG = re.compile(r"^(-?\d+)(?:<([^>]*)>)?")
KEEP_ALWAYS = {"execve", "clone", "clone3", "pipe2", "pipe", "dup2", "dup3", "wait4", "exit_group"}
BLOCKING = {"read", "wait4"}


def parse(text):
    """Yield (pid, start, end, name, full_text, unfinished) per system call."""
    open_calls = {}
    out = []
    for raw in text.splitlines():
        m = LINE.match(raw)
        if not m:
            continue
        pid, ts, rest = int(m[1]), float(m[2]), m[3]
        if rest.startswith("+++") or rest.startswith("---"):
            out.append({"pid": pid, "start": ts, "end": ts, "name": rest[:3], "text": rest, "unfinished": False})
            continue
        u = UNFINISHED.match(rest)
        if u:
            ev = {"pid": pid, "start": ts, "end": None, "name": u[1], "text": f"{u[1]}({u[2]}", "unfinished": True}
            open_calls[pid] = ev
            out.append(ev)
            continue
        r = RESUMED.match(rest)
        if r:
            ev = open_calls.pop(pid)
            assert ev["name"] == r[1], raw
            ev["text"] += r[2]
            ev["end"] = ts
            continue
        name = rest.split("(", 1)[0]
        out.append({"pid": pid, "start": ts, "end": ts, "name": name, "text": rest, "unfinished": False})
    assert not open_calls, open_calls
    return out


def first_fd(ev):
    args = ev["text"].split("(", 1)[1]
    m = FD_ARG.match(args)
    return (int(m[1]), m[2]) if m else (None, None)


def kept(ev):
    if ev["name"] in KEEP_ALWAYS:
        return True
    if ev["name"] in ("close", "read", "write"):
        fd, obj = first_fd(ev)
        return fd is not None and (fd < 3 or (obj or "").startswith("pipe:"))
    return False


def ret_fd(ev):
    m = re.search(r"= (\d+)<", ev["text"])
    return int(m[1]) if m else None


def build(text):
    evs = parse(text)
    sh = evs[0]["pid"]
    assert evs[0]["name"] == "execve"
    t0 = evs[0]["start"]
    # dropped opens must be closed before the process's next kept call
    pending = {}
    for ev in evs:
        if ev["name"] in ("openat", "open") and ret_fd(ev) is not None:
            pending.setdefault(ev["pid"], set()).add(ret_fd(ev))
        elif ev["name"] == "close" and not kept(ev):
            pending.get(ev["pid"], set()).discard(first_fd(ev)[0])
        elif kept(ev):
            assert not pending.get(ev["pid"]), (ev, pending)
    exited = {ev["pid"] for ev in evs if ev["name"] == "+++"}
    steps = []
    for i, ev in enumerate(evs):
        if not kept(ev):
            continue
        us = lambda t: round((t - t0) * 1e6)
        if ev["unfinished"] and ev["name"] in BLOCKING:
            head = ev["text"].split("(", 1)[0] + "(" + ev["text"].split("(", 1)[1].split(",", 1)[0] + ", ...)"
            if ev["name"] == "wait4":
                head = "wait4(-1, ...)"
            steps.append((us(ev["start"]), i, 0, {"pid": ev["pid"], "phase": "begin", "text": head}))
            steps.append((us(ev["end"]), i, 1, {"pid": ev["pid"], "phase": "end", "text": ev["text"]}))
        else:
            steps.append((us(ev["start"]), i, 0, {"pid": ev["pid"], "phase": "call", "text": ev["text"]}))
        if ev["name"] == "exit_group":
            assert ev["pid"] in exited
    steps.sort(key=lambda s: (s[0], s[1], s[2]))
    return {"shell_pid": sh, "steps": [dict(t_us=t, **d) for t, _, _, d in steps]}


def classify(text):
    evs = parse(text)
    w = next(e["start"] for e in evs if e["name"] == "write" and first_fd(e)[1] and first_fd(e)[1].startswith("pipe:"))
    r = next(e["start"] for e in evs if e["name"] == "read" and first_fd(e)[1] and first_fd(e)[1].startswith("pipe:"))
    return "reader-first" if r < w else "writer-first"


def main(rundir):
    files = sorted(Path(rundir).glob("t*.txt"), key=lambda p: int(p.stem[1:]))
    counts = {"reader-first": 0, "writer-first": 0}
    chosen = {}
    for f in files:
        text = f.read_text()
        c = classify(text)
        counts[c] += 1
        if c not in chosen:
            chosen[c] = (f.name, text)
    out = {
        "command": "sh -c 'ls /etc | wc -l' < /dev/null > out.txt 2> err.txt",
        "init_fds": {"0": "/dev/null", "1": "out.txt", "2": "err.txt"},
        "summary": {"runs": len(files), **counts},
        "runs": {},
    }
    for c in ("reader-first", "writer-first"):
        name, text = chosen[c]
        out["runs"][c] = {"source": name, **build(text)}
    json.dump(out, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main(sys.argv[1])

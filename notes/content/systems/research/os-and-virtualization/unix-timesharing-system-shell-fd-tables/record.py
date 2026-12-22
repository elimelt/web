"""Records the system calls dash makes for each command line in LINES.

Each line runs inside a script, between two `cd .` markers, so dash forks for
it as an interactive shell would (dash execs the last command of a script
without forking). strace -ff writes one file per process. For the shell, the
calls between the two chdir markers are kept; for each child, the calls up to
and including its successful execve, since what the program does after exec
is not the shell's work.

Normalization (applied the same way in the figure's test to the planned
calls): fork for clone, pipe for pipe2, open for openat with the flags
reduced to r, w or a; in the shell, fcntl(n, F_DUPFD, 10) is kept as a save
of descriptor n, and in a child it is dropped along with every other fcntl;
closes of descriptors 10 and up (dash's saved copies and the script it reads)
are dropped, as are failed calls (close(-1), execve tries along
PATH) and waits with WNOHANG; a close(n) directly followed by dup2(x, n) is
dropped, since dup2 closes n itself. dash saves and restores redirected
descriptors even in a child that is about to exec; the dropped calls are that
bookkeeping.

usage: python3 record.py > recorded.json   (needs dash and strace; a few seconds)
"""
import glob, json, os, re, shutil, subprocess, tempfile

LINES = [
    "ls > there",
    "ls >> there",
    "cat < in.txt",
    "cat < in.txt > copy.txt",
    "ls | wc -l",
    "cat < in.txt | wc -l > count.txt",
    "ls | sort -r | head -n 3",
    "ls nosuch 2> err.txt",
    "ls nosuch > all.txt 2>&1",
    "ls nosuch 2>&1 > all.txt",
    "sleep 0 &",
    "ls | wc -l &",
    "cat in.txt | sort > sorted.txt &",
    "ls",
    "ls > x &",
    "cat < in.txt &",
    "ls nosuch 2>&1 | wc -l",
    "cat < in.txt | wc -l &",
    "wc -l < in.txt > n.txt 2> e.txt",
    "cat 0< in.txt 3> x.txt",
    "ls > a > b",
    "ls | cat | cat | wc -c",
]

CALL = re.compile(r"^(\w+)\((.*)\)\s+= (-?\d+|\?)")


def parse(path):
    out = []
    for raw in open(path):
        m = CALL.match(raw.strip())
        if not m:
            continue
        name, args, ret = m.group(1), m.group(2), m.group(3)
        out.append((name, args, None if ret == "?" else int(ret)))
    return out


def flags(f):
    if "O_APPEND" in f:
        return "a"
    if "O_WRONLY" in f or "O_RDWR" in f:
        return "w"
    return "r"


def record(line):
    d = tempfile.mkdtemp()
    try:
        open(os.path.join(d, "in.txt"), "w").write("b\na\nc\n")
        open(os.path.join(d, "script.sh"), "w").write(f"cd .\n{line}\ncd .\n:\n")
        subprocess.run(
            ["strace", "-ff", "-o", os.path.join(d, "tr"), "-e",
             "trace=clone,clone3,fork,vfork,pipe,pipe2,dup2,dup3,close,openat,open,execve,wait4,chdir,fcntl",
             "dash", "script.sh"],
            cwd=d, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
        files = {int(p.rsplit(".", 1)[1]): parse(p) for p in glob.glob(os.path.join(d, "tr.*"))}
        shell = min(files)
        names = {shell: "shell"}
        procs = []

        def norm(calls, keep_until_exec, pid):
            res = []
            saved = set()
            for name, args, ret in calls:
                if ret is not None and ret < 0:
                    continue
                if name == "fcntl":
                    if "F_DUPFD" in args:
                        saved.add(ret)
                        if not keep_until_exec:
                            res.append({"call": "save", "fd": int(args.split(",")[0]), "ret": ret})
                    continue
                if name in ("clone", "clone3", "fork", "vfork"):
                    child = ret
                    names[child] = f"child {len(names)}"
                    res.append({"call": "fork", "ret": names[child]})
                elif name in ("pipe", "pipe2"):
                    fds = [int(x) for x in re.findall(r"\d+", args.split("]")[0])]
                    res.append({"call": "pipe", "ret": fds})
                elif name in ("dup2", "dup3"):
                    a, b = [int(x) for x in args.split(",")[:2]]
                    res.append({"call": "dup2", "from": a, "to": b})
                elif name == "close":
                    fd = int(args)
                    if fd in saved or fd >= 10:
                        continue
                    res.append({"call": "close", "fd": fd})
                elif name in ("openat", "open"):
                    path = re.search(r'"([^"]*)"', args).group(1)
                    res.append({"call": "open", "path": path, "mode": flags(args), "ret": ret})
                elif name == "execve":
                    argv = re.findall(r'"([^"]*)"', args.split("[", 1)[1].split("]", 1)[0])
                    res.append({"call": "exec", "argv": argv})
                    if keep_until_exec:
                        break
                elif name == "wait4":
                    if "WNOHANG" in args:
                        continue
                    res.append({"call": "wait", "ret": ret})
                elif name == "chdir":
                    res.append({"call": "chdir"})
            # a close(n) directly followed by dup2(x, n)
            out = []
            for i, c in enumerate(res):
                nxt = res[i + 1] if i + 1 < len(res) else None
                if c["call"] == "close" and nxt and nxt["call"] == "dup2" and nxt["to"] == c["fd"]:
                    continue
                out.append(c)
            return out

        sh = norm(files[shell], False, shell)
        marks = [i for i, c in enumerate(sh) if c["call"] == "chdir"]
        sh = sh[marks[0] + 1:marks[1]]
        for c in sh:
            if c["call"] == "wait":
                c["ret"] = names[c["ret"]]
        procs.append({"name": "shell", "calls": sh})
        for pid in sorted(p for p in files if p != shell):
            if pid not in names:
                continue
            calls = norm(files[pid], True, pid)
            procs.append({"name": names[pid], "calls": calls})
        return {"line": line, "procs": procs}
    finally:
        shutil.rmtree(d)


def version():
    out = subprocess.run(["dpkg-query", "-W", "-f", "${Version}", "dash"], capture_output=True, text=True).stdout
    return out.strip()


if __name__ == "__main__":
    print(json.dumps({"dash": version(), "lines": [record(l) for l in LINES]}, indent=1))

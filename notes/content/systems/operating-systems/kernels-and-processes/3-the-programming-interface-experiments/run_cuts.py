"""Run pipeline_cut for every set of deleted closes and record what happened.

A run has hung when every process left in its group sleeps for 0.25 s with no
change in its CPU time. For those, record who is left and in which call.
Usage: gcc -w -o pipeline_cut pipeline_cut.c && python3 run_cuts.py > cuts.json
With masks as arguments it runs those instead, and any line can be deleted.
"""
import json, os, signal, subprocess, sys, tempfile, time
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__))
BIN = os.path.join(HERE, "pipeline_cut")

def group(pgid):
    out = []
    for d in os.listdir("/proc"):
        if not d.isdigit(): continue
        try:
            raw = open(f"/proc/{d}/stat").read()
            comm = raw[raw.index("(") + 1:raw.rindex(")")]
            f = raw[raw.rindex(")") + 2:].split()
            if int(f[2]) != pgid or f[0] == "Z": continue
            nr = open(f"/proc/{d}/syscall").read().split()
            out.append((comm, f[0], int(f[11]) + int(f[12]), nr[0], nr[1] if len(nr) > 1 else ""))
        except (OSError, ValueError):
            pass
    return sorted(out)

NAMES = {"0": "read", "1": "write", "61": "wait4"}

def one(job):
    mask, kind = job
    with tempfile.TemporaryDirectory() as t:
        os.mkdir(f"{t}/dir")
        for n in "abc": open(f"{t}/dir/{n}", "w").close()
        with open(f"{t}/out", "wb") as o, open(f"{t}/err", "wb") as e, open("/dev/null") as i:
            p = subprocess.Popen([BIN, str(mask), kind], cwd=t, stdin=i, stdout=o, stderr=e, start_new_session=True,
                                 env={"PATH": "/usr/bin:/bin", "LC_ALL": "C"})
        shell_done = None
        last, since, res = None, time.time(), None
        t0 = time.time()
        while True:
            if p.poll() is not None and shell_done is None: shell_done = p.returncode
            g = group(p.pid)
            if not g and shell_done is not None:
                res = {"end": "done", "left": []}; break
            if g != last: last, since = g, time.time()
            elif all(x[1] == "S" for x in g) and time.time() - since > 0.25:
                res = {"end": "hung", "left": [[x[0], NAMES.get(x[3], x[3]), int(x[4], 16)] for x in g]}; break
            if os.path.getsize(f"{t}/out") > 1 << 20 or time.time() - t0 > 3:
                res = {"end": "runs on", "left": [[x[0], NAMES.get(x[3], x[3])] for x in g]}; break
            time.sleep(0.01)
        try: os.killpg(p.pid, signal.SIGKILL)
        except ProcessLookupError: pass
        p.wait()
        res["shell"] = shell_done
        out = open(f"{t}/out", "rb").read(200).decode()
        res["out"] = out if len(out) < 100 else out[:20] + "..."
        res["err"] = open(f"{t}/err").read(200)
        return mask, kind, res

CLOSES = 0b0011110110  # lines 1, 2, 4, 5, 6 and 7
jobs = [(m, k) for k in ("ls", "yes") for m in range(1024) if not m & ~CLOSES]
if len(sys.argv) > 1: jobs = [(int(x, 0), k) for k in ("ls", "yes") for x in sys.argv[1:]]
with ThreadPoolExecutor(8) as ex: rows = list(ex.map(one, jobs))
lines = [json.dumps({"cut": m, "cmd": k, **{x: r[x] for x in ("end", "left", "out")}}, separators=(",", ":")) for m, k, r in rows]
print("[\n" + ",\n".join(lines) + "\n]")

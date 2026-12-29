"""wait.py FILE: compiles wait.c, runs it five times on FILE (256 MiB or more, written in full) and keeps the medians
and ranges in wait.json. With the machine to itself."""
import json, os, statistics as st, subprocess, sys, tempfile
H = os.path.dirname(os.path.abspath(__file__)); rows = {}
with tempfile.TemporaryDirectory() as t:
    subprocess.run(["cc", "-O2", "-Wall", "-o", f"{t}/wait", f"{H}/wait.c"], check=True)
    for _ in range(5):
        for l in subprocess.run([f"{t}/wait", sys.argv[1]], check=True, capture_output=True, text=True).stdout.splitlines():
            r = json.loads(l); rows.setdefault((r["how"], r["wait"]), []).append(r)
out = [dict(how=h, wait=w, **{k: [st.median(x[k] for x in v), min(x[k] for x in v), max(x[k] for x in v)] for k in ("answer", "each", "other")}) for (h, w), v in rows.items()]
json.dump(out, open(f"{H}/wait.json", "w"), separators=(",", ":"))
for r in out: print(r)

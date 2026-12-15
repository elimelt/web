import json, subprocess, re, sys, os
HERE = os.path.dirname(os.path.abspath(__file__))
LOADER = os.path.join(HERE, "loadinfo")
def run(kind, val, reps=3):
    src = subprocess.run([sys.executable, os.path.join(HERE, "gen.py"), kind, str(val)], capture_output=True, text=True, check=True).stdout
    c, o = f"/tmp/v_{kind}_{val}.c", f"/tmp/v_{kind}_{val}.o"
    open(c, "w").write(src)
    subprocess.run(["clang", "-O2", "-g", "-target", "bpf", "-I", HERE, "-c", c, "-o", o], check=True)
    rows = {}
    for r in range(reps):
        for line in subprocess.run([LOADER, o, "4"], capture_output=True, text=True).stdout.splitlines():
            d = json.loads(line)
            m = re.search(r"processed (\d+) insns .*total_states (\d+) peak_states (\d+)", d.get("stats", ""))
            vt = re.search(r"verification time (\d+) usec", d.get("vtime", ""))
            e = rows.setdefault(d["prog"], {"kind": kind, "param": val, "prog": d["prog"], "ok": d["err"] == 0, "vtime_us": []})
            if m: e.update(processed=int(m[1]), total_states=int(m[2]), peak_states=int(m[3]))
            if vt: e["vtime_us"].append(int(vt[1]))
            if d["err"]: e["error"] = d.get("logtail", "")[-300:]
            e.setdefault("load_s", []).append(d["load_s"])
    return list(rows.values())
out = []
for n in [1, 10, 100, 1000, 10000, 30000, 60000, 90000, 100000, 1000000, 10000000]:
    out += run("loop", n); print("loop", n, file=sys.stderr)
for k in range(1, 22):
    out += run("paths", k); print("paths", k, file=sys.stderr)
json.dump(out, open(os.path.join(HERE, "results.json"), "w"), indent=1)

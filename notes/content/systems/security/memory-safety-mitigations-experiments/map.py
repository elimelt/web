"""map.py DIR [RUNS]: runs the seven builds for every write that ends at
offset 0 to 72 of the struct, RUNS times each, and prints map.json
(kept beside the figure, src/figures/.../write-map/).

What a run did is one letter:
  .  ended normally, role still 0      !  ended normally, role changed
  x  crashed                           X  crashed, after printing a wrong role
  c  canary abort after a wrong role   C  canary abort, role still 0
  F  stopped by FORTIFY before the copy
  S  AddressSanitizer   U  UBSan   P  Rust panic
A cell shows its commonest letter. "rare" lists every cell that varied."""
import collections, concurrent.futures as cf, json, os, re, subprocess, sys

DIR, RUNS = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 32
BUILDS = ["none", "canary", "fortify", "distro", "ubsan", "asan", "rust"]
SIGNAL = {-4: "SIGILL", -5: "SIGTRAP", -6: "SIGABRT", -7: "SIGBUS", -8: "SIGFPE", -11: "SIGSEGV"}
OFFSETS = range(73)
ENV = os.environ | {"ASAN_OPTIONS": "symbolize=0"}  # same verdicts, 40 times faster

def run(build, mode, offset):
    n = offset + 1 if mode == "copy" else offset
    p = subprocess.run([os.path.join(DIR, build), mode, str(n)], capture_output=True, timeout=20, env=ENV)
    out, err = p.stdout.decode(errors="replace"), p.stderr.decode(errors="replace")
    role = re.search(r"role=(-?\d+)", out)
    wrong = bool(role) and role[1] != "0"
    if "buffer overflow detected" in err: k = "F"
    elif "stack smashing" in err: k = "c" if wrong else "C"
    elif "AddressSanitizer" in err: k = "S"
    elif "runtime error" in err: k = "U"
    elif "panicked" in err: k = "P"
    elif p.returncode in SIGNAL: k = "X" if wrong else "x"
    elif p.returncode == 0: k = "!" if wrong else "."
    else: k = "?"
    return k, role and int(role[1]), SIGNAL.get(p.returncode, f"exit {p.returncode}"), out.count("done")

def cell(key):
    return key, collections.Counter(run(*key) for _ in range(RUNS))

def said(build, mode, offset):
    """What one run printed, with addresses and paths taken out."""
    n = offset + 1 if mode == "copy" else offset
    p = subprocess.run([os.path.join(DIR, build), mode, str(n)], capture_output=True, text=True, env=ENV)
    err = [l for l in p.stderr.splitlines() if l and not l.startswith(("====", "thread", "note:"))][:1]
    err = [re.sub(r"^==\d+==| on address.*", "", l) for l in err]
    return p.stdout.splitlines() + err + [SIGNAL.get(p.returncode, f"exit {p.returncode}")]

keys = [(b, m, o) for b in BUILDS for m in ("copy", "index") for o in OFFSETS]
with cf.ThreadPoolExecutor(4) as pool:
    got = dict(pool.map(cell, keys))
out = {"runs": RUNS, "map": {}, "roles": {}, "rare": [], "said": []}
for b in BUILDS:
    out["map"][b] = {}
    for m in ("copy", "index"):
        line = ""
        for o in OFFSETS:
            seen = collections.Counter()
            for (k, *_), c in got[b, m, o].items(): seen[k] += c
            top = seen.most_common(1)[0][0]
            line += top
            if len(seen) > 1: out["rare"].append([b, m, o, dict(seen)])
            for (k, role, how, done), c in got[b, m, o].items():
                if role: out["roles"].setdefault(f"{m} {o}", role)
        out["map"][b][m] = line
        print(f"{b:8}{m:6}{line}", file=sys.stderr)
for m in ("copy", "index"):
    for o in (15, 17, 21, 29, 44):
        for b in BUILDS: out["said"].append([b, m, o, said(b, m, o)])
print(json.dumps(out))

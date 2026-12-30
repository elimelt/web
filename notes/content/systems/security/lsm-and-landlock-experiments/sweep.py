"""sweep.py ROOT PART PARTS OUT: runs report.py in the box under every policy the page's figure can show, and records
what came of it, what the program says, and whether it could also have read the key or changed the data.
ROOT is a tree made by mkroot.sh. Every part needs its own.
sweep.py pack OUT...: puts the parts together as sweep.json, one character for each policy."""
import itertools, json, os, subprocess, sys

# System folders belong to root, so granting rosa's programs a write there changes nothing.
FOLDERS = [("/", "-rw"), ("/usr", "-r"), ("/usr/bin", "-r"), ("/usr/lib", "-r"), ("/usr/share", "-r"), ("/etc", "-r"),
           ("/home/rosa", "-rw"), ("/home/rosa/report", "-rw"), ("/home/rosa/report/out", "-rw")]
ENV = {"PATH": "/usr/bin", "HOME": "/home/rosa", "PYTHONDONTWRITEBYTECODE": "1"}
TRY = """
for name, mode in (("/home/rosa/.ssh/id_ed25519", "r"), ("data.csv", "r+")):
    try: open(name, mode); print("yes")
    except PermissionError: print("no")
"""


POLICIES = ["".join(p) for p in itertools.product(*(c for _, c in FOLDERS))]


def inside():
    os.chroot(R); os.chdir("/home/rosa/report")
    os.setgroups([]); os.setresgid(1000, 1000, 1000); os.setresuid(1000, 1000, 1000)


def box(policy, *cmd):
    grants = [("rw:" if g == "w" else "r:") + f for (f, _), g in zip(FOLDERS, policy) if g != "-"]
    return subprocess.run(["/usr/bin/box", *grants, "--", "/usr/bin/python3", "-S", *cmd],
                          env=ENV, preexec_fn=inside, capture_output=True, text=True)


def record(part, parts, dest):
    runs, report = {}, R + "/home/rosa/report/out/report.txt"
    for p in POLICIES[part::parts]:
        if os.path.exists(report): os.unlink(report)
        r = box(p, "report.py")
        out = open(report).read().strip() if os.path.exists(report) else None
        can = box(p, "-c", TRY).stdout.split() if "Traceback" in r.stderr or out else ["no", "no"]
        runs[p] = [r.returncode, out, r.stderr.strip().splitlines(), can]
    json.dump(runs, open(dest, "w"))


def pack(files):
    runs = {k: v for f in files for k, v in json.load(open(f)).items()}
    kinds = []
    for p in POLICIES:
        if runs[p][:3] not in kinds: kinds.append(runs[p][:3])
    json.dump({"folders": [f for f, _ in FOLDERS], "choices": [c for _, c in FOLDERS],
               "kinds": [{"exit": e, "report": o, "says": s} for e, o, s in kinds],
               "came": "".join(str(kinds.index(runs[p][:3])) for p in POLICIES),
               "key": "".join("ny"[runs[p][3][0] == "yes"] for p in POLICIES),
               "data": "".join("ny"[runs[p][3][1] == "yes"] for p in POLICIES)}, open("sweep.json", "w"), indent=1)


if sys.argv[1] == "pack": pack(sys.argv[2:])
else:
    R = sys.argv[1]
    record(int(sys.argv[2]), int(sys.argv[3]), sys.argv[4])

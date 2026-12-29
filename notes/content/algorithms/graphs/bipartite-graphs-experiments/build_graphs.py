"""Build bipartite edge lists from real data.

  python3 build_graphs.py DATA_DIR OUT_DIR

DATA_DIR holds MAINTAINERS (Linux v6.18) and bare blobless clones cpython.git
and linux.git. Writes OUT_DIR/<name>.txt ("nL nR m" then "u v" lines) and
prints a JSON summary of each graph. The histories are read from the two commits
that the recorded runs used. git takes a date without a time as that day at the
present time of day, so a few commits of the first day may come or go.
"""
import json
import re
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

data, out = Path(sys.argv[1]), Path(sys.argv[2])
out.mkdir(parents=True, exist_ok=True)


def write(name, pairs, left_label, right_label):
    L, R = {}, {}
    edges = set()
    for a, b in pairs:
        edges.add((L.setdefault(a, len(L)), R.setdefault(b, len(R))))
    edges = sorted(edges)
    with open(out / f"{name}.txt", "w") as f:
        f.write(f"{len(L)} {len(R)} {len(edges)}\n")
        f.writelines(f"{u} {v}\n" for u, v in edges)
    deg = defaultdict(int)
    for u, _ in edges:
        deg[u] += 1
    print(json.dumps({"name": name, "left": left_label, "right": right_label, "nL": len(L), "nR": len(R), "m": len(edges)}))


# 1. Linux MAINTAINERS: maintainers and reviewers (M:, R:) against sections.
email = re.compile(r"<([^>]+)>")
pairs, section = [], None
started = False
for line in (data / "MAINTAINERS").read_text(encoding="utf-8").splitlines():
    if line.startswith("3C59X NETWORK DRIVER"):
        started = True  # the first section; everything above is the file's preamble
    if not started:
        continue
    if line and not re.match(r"^[A-Z]:\t", line):
        section = line.strip()
    elif line.startswith(("M:\t", "R:\t")) and section:
        m = email.search(line)
        who = (m.group(1) if m else line[3:]).strip().lower()
        pairs.append((who, section))
write("maintainers", pairs, "people (M:, R:)", "sections")


# 2-3. Author-file graphs from git history (non-merge commits).
def history(repo, since, name, commit):
    log = subprocess.run(
        ["git", "-C", str(data / repo), "-c", "log.showRoot=false", "log", "--no-merges", "--no-renames", f"--since={since}", "--format=@%ae", "--name-only", commit],
        check=True, capture_output=True, text=True,
    ).stdout
    pairs, who = [], None
    for line in log.splitlines():
        if line.startswith("@"):
            who = line[1:].strip().lower()
        elif line:
            pairs.append((who, line))
    write(name, pairs, f"authors since {since}", "files")


history("cpython.git", "2023-01-01", "cpython", "67c62c1ee4a98fd69fdffd9e4c2e215e51224390")
history("linux.git", "2025-06-01", "linux", "13781efe819fdb9a5f5b786f7711214566dde6f0")

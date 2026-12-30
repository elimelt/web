#!/bin/bash
# where.sh OUT: for on-slow-disk.sh. The big writer beside the neighbour, with the kernel stacks of the neighbour's three
# threads and of the writer read every 4 ms, to see what each of them is waiting for.
set -eu
B=${BUILD:-$(dirname "$0")}
"$B/neighbour" "$DISK" 24 > "$1.near" & N=$!
while ! grep -q ready "$1.near" 2>/dev/null; do sleep 0.1; done
"$B/writer" "$DISK/big" 3300 plain > "$1.far" & W=$!
sleep 1
python3 - "$N" "$W" > "$1.stacks" <<'P'
import collections, os, sys, time
near, far = sys.argv[1:]
tasks = dict(zip(("main", "append", "fsync", "read"), sorted(os.listdir(f"/proc/{near}/task"), key=int)))
names = {f"/proc/{near}/task/{t}/stack": k for k, t in tasks.items() if k != "main"}
names[f"/proc/{far}/task/{far}/stack"] = "writer"
seen = {k: collections.Counter() for k in names.values()}
end = time.time() + 18
while time.time() < end:
    for path, k in names.items():
        try: s = open(path).read()
        except OSError: continue
        f = [l.split()[1].split("+")[0] for l in s.splitlines() if l.startswith("[<")]
        seen[k][" < ".join(f[:9])] += 1
    time.sleep(0.004)
for k, c in seen.items():
    n = sum(c.values())
    for s, m in c.most_common(12): print(f"{k}\t{100 * m / n:.1f}%\t{s}")
P
wait

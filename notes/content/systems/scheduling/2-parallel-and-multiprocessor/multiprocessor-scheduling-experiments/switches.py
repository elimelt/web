"""Do two CPUs switch at the same moment? Reads what switches.c prints.

For every turn: how far into the 4 ms of the timer tick it began, against the
usual place on the first CPU. Then, tick by tick, whether both CPUs run the
same program, and how often that changes in a run.

  gcc -O2 -pthread -o /tmp/switches switches.c
  for i in 1 2 3 4 5; do /tmp/switches 2 3 4 > /tmp/run$i.txt; done
  python3 -I switches.py /tmp/run?.txt > switches.txt
"""
import sys
from bisect import bisect_right
from statistics import median

TICK = 4000.0
print("run cpu turns  begun within 0.25 ms of the tick")
notes = []
for run, name in enumerate(sys.argv[1:], 1):
    rows = [(float(t), int(cpu), prog) for prog, cpu, t in map(str.split, open(name))]
    cpus = sorted({c for _, c, _ in rows})
    base = median(t % TICK for t, c, _ in rows if c == cpus[0])
    off = lambda t: (t - base + TICK / 2) % TICK - TICK / 2
    lanes = {}
    for c in cpus:
        lanes[c] = sorted((t, p) for t, k, p in rows if k == c)
        near = sum(abs(off(t)) < 250 for t, _ in lanes[c])
        print(f"{run:3} {c:3} {len(lanes[c]):5}  {100 * near / len(lanes[c]):.1f}%")
    start, end = max(l[0][0] for l in lanes.values()), min(l[-1][0] for l in lanes.values())
    holder = lambda c, t: lanes[c][bisect_right(lanes[c], (t, "Z")) - 1][1]
    middles = [start + TICK * (k + 0.5) for k in range(int((end - start) / TICK))]
    same = [holder(cpus[0], t) == holder(cpus[1], t) for t in middles]
    flips = sum(a != b for a, b in zip(same, same[1:]))
    notes.append(f"{run:3}  {100 * sum(same) / len(same):5.1f}%  {flips}")
print("\nrun  both CPUs on the same program  changes")
print("\n".join(notes))

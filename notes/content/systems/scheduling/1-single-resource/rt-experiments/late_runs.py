"""What the late runs in results.json can and can't be blamed on.

  python3 late_runs.py results.json

1. Late runs up to 80% load, where neither rule should ever be late.
2. EDF runs that were late and runs in which a budget ran out. A late job in
   rtrun.c goes straight on into the next one without sleeping, on what is
   left of the same budget, so a late run usually uses up a budget too.
3. For each late run of a set that the check cleared: the shortest single pause
   of the CPU, at the worst moment, that makes some job as late as was seen.
"""
import json, math, sys

LONGEST_PAUSE = 13.24  # ms, gapmon.txt
sets = json.load(open(sys.argv[1]))["sets"]


def lateness(tasks, i, pause):
    """How late a job of task i can be after a pause, all times in us."""
    cost, period = tasks[i]
    worst, job = -math.inf, 0
    while True:
        window = pause + (job + 1) * cost
        while window < 5e6:
            busy = pause + (job + 1) * cost + sum(math.ceil(window / t) * c for c, t in tasks[:i])
            if busy == window:
                break
            window = busy
        worst = max(worst, window - (job + 1) * period)
        if window <= (job + 1) * period or window >= 5e6:
            return worst
        job += 1


for rule in ("rm", "edf"):
    runs = [x for s in sets if s["target_u"] <= 0.8 for x in s["runs"][rule]]
    print(f"{rule}: {sum(bool(x['misses']) for x in runs)} of {len(runs)} runs late up to 80% load")
edf = [x for s in sets for x in s["runs"]["edf"]]
late = [x for x in edf if x["misses"]]
print(f"edf: {len(late)} late runs, {sum(bool(x['overruns']) for x in late)} of them with a budget used up")

need = []
for s in sets:
    tasks = sorted(s["tasks"], key=lambda x: x[1])
    for x in s["runs"]["rm"]:
        if s["rm_rta_schedulable"] and x["misses"]:
            seen = x["max_lateness_ms"] * 1000
            need.append(next(p for p in range(0, 100000, 100)
                             if max(lateness(tasks, i, p) for i in range(len(tasks))) >= seen) / 1000)
print(f"cleared sets: {len(need)} late runs, {sum(n > LONGEST_PAUSE for n in need)} need a pause above {LONGEST_PAUSE} ms, up to {max(need)}")

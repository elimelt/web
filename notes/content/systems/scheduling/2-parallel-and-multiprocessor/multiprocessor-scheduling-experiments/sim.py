"""Event-driven reference for the BarrierGantt figure.

A bulk-synchronous program (threads running STEPS supersteps of W ticks of
work, separated by a barrier) shares two CPUs with another program or with a
CPU-bound thread. Policies: per-CPU round robin with a sleeping ("block") or
spinning ("spin") barrier, gang scheduling, and space sharing. One tick is
0.05 ms. The figure's model (model.ts) steps tick by tick; this file jumps
from event to event (a step's work ends, a quantum or slot ends, a barrier
releases), so the two share only the rules, not the code.

Run: python3 -I sim.py   (prints finish times for every preset and policy)
"""

W, STEPS, CPUS, TICK_MS = 20, 8, 2, 0.05
PRESETS = {
    "hog": dict(programs=1, hog=True, policies=["block", "spin", "space"], order=[[0], ["hog", 0]]),
    "two": dict(programs=2, hog=False, policies=["block", "spin", "gang", "space"], order=[[0, 1], [1, 0]]),
}
QUANTA = [x / 10 for x in range(5, 31)]  # 0.5 .. 3.0 ms


def threads(p, policy):
    if policy == "space":
        ts = [dict(prog=i, cpu=i, work=2 * W) for i in range(p["programs"])]
    else:
        ts = [dict(prog=i, cpu=c, work=W) for i in range(p["programs"]) for c in range(CPUS)]
    if p["hog"]:
        ts.append(dict(prog=-1, cpu=1, work=0))
    return ts


def simulate(key, policy, q_ms):
    p = PRESETS[key]
    q = round(q_ms / TICK_MS)
    ts = threads(p, policy)
    n = len(ts)
    left = [t["work"] for t in ts]
    steps = [0] * n
    waiting = [False] * n
    done = [False] * n
    members = [[j for j, t in enumerate(ts) if t["prog"] == g] for g in range(p["programs"])]
    arrived = [0] * p["programs"]
    finish = [None] * p["programs"]
    acct = dict(work=0, spin=0, hog=0, idle=0)

    queues = []
    for c in range(CPUS):
        order = [("hog" if o == "hog" else o) for o in p["order"][c]]
        here = [j for j, t in enumerate(ts) if t["cpu"] == c]
        rank = lambda j: (order.index("hog" if ts[j]["prog"] < 0 else ts[j]["prog"]) if ("hog" if ts[j]["prog"] < 0 else ts[j]["prog"]) in order else 99, j)
        queues.append(sorted(here, key=rank))
    cur = [None] * CPUS
    used = [0] * CPUS

    def runnable(j):
        return not done[j] and (policy == "spin" or not waiting[j])

    def release(g, t, by):
        arrived[g] = 0
        last = steps[by] >= STEPS
        if last:
            finish[g] = t
        for k in members[g]:
            waiting[k] = False
            if last:
                done[k] = True
            else:
                left[k] = ts[k]["work"]
                c = ts[k]["cpu"]
                if policy == "block" and k != by and cur[c] != k and k not in queues[c]:
                    queues[c].append(k)

    def choose(t):
        picks = []
        if policy == "gang":
            live = [g for g in range(p["programs"]) if finish[g] is None]
            g = live[(t // q) % len(live)]
            for c in range(CPUS):
                js = [k for k in members[g] if ts[k]["cpu"] == c and not done[k]]
                picks.append(js[0] if js else None)
            return picks
        for c in range(CPUS):
            j = cur[c]
            if j is not None and (not runnable(j) or used[c] >= q):
                if runnable(j):
                    queues[c].append(j)
                j = None
            if j is None:
                used[c] = 0
                while queues[c] and not runnable(queues[c][0]):
                    queues[c].pop(0)
                j = queues[c].pop(0) if queues[c] else None
            cur[c] = j
            picks.append(j)
        return picks

    t = 0
    while any(f is None for f in finish):
        picks = choose(t)
        # Length of the interval in which nothing changes.
        dt = 10**9
        if policy == "gang":
            dt = q - t % q
        for c, j in enumerate(picks):
            if j is None:
                continue
            if policy != "gang":
                dt = min(dt, q - used[c])
            if ts[j]["prog"] >= 0 and not waiting[j]:
                dt = min(dt, left[j])
        assert dt > 0
        arrivals = []
        for c, j in enumerate(picks):
            if j is None:
                acct["idle"] += dt
                continue
            used[c] += dt
            if ts[j]["prog"] < 0:
                acct["hog"] += dt
            elif waiting[j]:
                acct["idle" if policy == "gang" else "spin"] += dt
            else:
                acct["work"] += dt
                left[j] -= dt
                if left[j] == 0:
                    arrivals.append(j)
        t += dt
        for j in arrivals:  # in CPU order, as picks are
            g = ts[j]["prog"]
            steps[j] += 1
            arrived[g] += 1
            waiting[j] = True
            if arrived[g] == len(members[g]):
                release(g, t, j)
    return dict(finish=finish, end=t, **acct)


if __name__ == "__main__":
    for key, p in PRESETS.items():
        for pol in p["policies"]:
            row = []
            for qv in QUANTA:
                r = simulate(key, pol, qv)
                row.append(f"q={qv}: " + "/".join(f"{f * TICK_MS:g}" for f in r["finish"]) + f" spin={r['spin'] * TICK_MS:g}")
            print(key, pol, " | ".join(row))

"""Experiment 2: indivisible tasks placed on real machine shapes.

For each trace window and seed: sample 10% of the window's tasks (keeping each
user's tasks in submission order) and sample machines from the trace's 12,555
machines until each resource's capacity is at least the sampled demand divided
by RHO, so demand exceeds capacity. Then run progressive filling: repeatedly
pick the active user with the lowest fairness metric and place its next task
first-fit on the machine list. A user whose next task fits on no machine stops
receiving tasks. Policies:

  drf      metric = dominant share max(cpu/C_cpu, mem/C_mem)
  asset    metric = cpu/C_cpu + mem/C_mem
  cpu      metric = cpu/C_cpu (single-resource fairness on CPU)
  slots-K  each machine is cut into K equal slots; a task takes
           ceil(max(cpu, mem) / slot) slots on one machine; metric = slots held

    python3 -I placement.py ARR_DIR OUT.json
"""
import heapq, json, os, sys
import numpy as np

RHO = 2.0
FRAC = 0.10
SEEDS = range(5)
POLICIES = ['drf', 'asset', 'cpu', 'slots-4', 'slots-8', 'slots-16', 'slots-32', 'slots-64']


def setup(z, mach, seed):
    rng = np.random.default_rng(seed)
    keep = np.sort(rng.choice(len(z['cpu']), int(len(z['cpu']) * FRAC), replace=False))
    user, cpu, mem = z['user'][keep], z['cpu'][keep], z['mem'][keep]
    order = rng.permutation(len(mach['cpu']))
    mc, mm = mach['cpu'][order], mach['mem'][order]
    need = np.array([cpu.sum(), mem.sum()]) / RHO
    k = int(max(np.searchsorted(np.cumsum(mc), need[0]), np.searchsorted(np.cumsum(mm), need[1]))) + 1
    _, user = np.unique(user, return_inverse=True)
    return user, cpu, mem, mc[:k].copy(), mm[:k].copy()


def run(policy, user, cpu, mem, mc, mm, inflate=None):
    """inflate = (uid, cpu_factor, mem_factor): that user states bigger tasks."""
    n = user.max() + 1
    queues = [np.flatnonzero(user == u) for u in range(n)]
    scpu, smem = cpu.copy(), mem.copy()
    if inflate:
        u, a, b = inflate
        scpu[user == u] *= a
        smem[user == u] *= b
    C = np.array([mc.sum(), mm.sum()])
    fc, fm = mc.copy(), mm.copy()
    slots = policy.startswith('slots')
    if slots:
        K = int(policy.split('-')[1])
        free_slots = np.full(len(mc), K, dtype=np.int64)
        tot_slots = K * len(mc)
    used = np.zeros((n, 2))
    held_slots = np.zeros(n)
    placed = np.zeros(n, dtype=np.int64)
    heap = [(0.0, u) for u in range(n)]
    heapq.heapify(heap)
    pos = [0] * n
    while heap:
        _, u = heapq.heappop(heap)
        j = queues[u][pos[u]]
        c, m = scpu[j], smem[j]
        if slots:
            q = np.ceil(np.maximum(c * K / mc, m * K / mm) - 1e-9).astype(np.int64)
            ok = free_slots >= q
        else:
            ok = (fc >= c - 1e-12) & (fm >= m - 1e-12)
        i = int(np.argmax(ok))
        if not ok[i]:
            continue  # user blocked: next task fits nowhere
        if slots:
            free_slots[i] -= q[i]
            held_slots[u] += q[i]
        fc[i] -= c; fm[i] -= m
        used[u] += (c, m)
        placed[u] += 1
        pos[u] += 1
        if pos[u] < len(queues[u]):
            if policy == 'drf':
                key = max(used[u, 0] / C[0], used[u, 1] / C[1])
            elif policy == 'asset':
                key = used[u, 0] / C[0] + used[u, 1] / C[1]
            elif policy == 'cpu':
                key = used[u, 0] / C[0]
            else:
                key = held_slots[u] / tot_slots
            heapq.heappush(heap, (key, u))
    return placed, used, C, queues


def metrics(placed, used, C, queues, cpu, mem):
    n = len(queues)
    backlog = np.array([placed[u] < len(queues[u]) for u in range(n)])
    dom = (used / C).max(1)
    # Tasks each user would get from a static 1/n partition of the pooled cluster.
    part = np.array([int(((np.cumsum(cpu[q]) <= C[0] / n) & (np.cumsum(mem[q]) <= C[1] / n)).sum()) for q in queues])
    viol = int(((placed < part - 1)).sum())
    db = dom[backlog]
    tot = used.sum(0) / C
    return {
        'util_cpu': float(tot[0]), 'util_mem': float(tot[1]),
        'users': int(n), 'backlogged': int(backlog.sum()),
        'dom_min': float(db.min()) if len(db) else None,
        'dom_med': float(np.median(db)) if len(db) else None,
        'dom_max': float(db.max()) if len(db) else None,
        'si_violations': viol,
    }


if __name__ == '__main__':
    arr, dest = sys.argv[1], sys.argv[2]
    mach = np.load(os.path.join(arr, 'machines.npz'))
    res = {}
    for f in sorted(os.listdir(arr)):
        if not f.startswith('w'):
            continue
        z = np.load(os.path.join(arr, f))
        w = f[1:4]
        res[w] = []
        for seed in SEEDS:
            user, cpu, mem, mc, mm = setup(z, mach, seed)
            row = {'seed': seed, 'tasks': int(len(cpu)), 'machines': int(len(mc))}
            for p in POLICIES:
                placed, used, C, queues = run(p, user, cpu, mem, mc, mm)
                row[p] = metrics(placed, used, C, queues, cpu, mem)
                if p in ('drf', 'asset'):
                    # Strategy-proofness probe: each of the 5 largest backlogged users
                    # states x1.5 or x2 on CPU, memory or both; count true tasks placed.
                    big = np.argsort([-len(q) for q in queues])[:5]
                    gains = []
                    for u in big:
                        if placed[u] >= len(queues[u]):
                            continue
                        for a, b in [(1.5, 1), (1, 1.5), (2, 1), (1, 2), (1.5, 1.5)]:
                            p2, *_ = run(p, user, cpu, mem, mc, mm, inflate=(u, a, b))
                            gains.append(p2[u] / placed[u])
                    row[p]['lie_max_gain'] = float(max(gains)) if gains else None
                    row[p]['lie_n_gain'] = int(sum(g > 1 for g in gains))
                    row[p]['lie_trials'] = len(gains)
            res[w].append(row)
            print(w, seed, json.dumps({k: (v if not isinstance(v, dict) else {kk: (round(vv, 3) if isinstance(vv, float) else vv) for kk, vv in v.items()}) for k, v in row.items()}), flush=True)
            json.dump(res, open(dest, 'w'), indent=1)

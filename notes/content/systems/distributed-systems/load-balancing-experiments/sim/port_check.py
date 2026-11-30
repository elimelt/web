"""A third, independent implementation (Python) of shortest-on-board with a periodic
board, used to cross-check the Go and in-page simulators at n=100, rho=0.9, T=10.

  python3 port_check.py 1 4   # seeds 1..3; prints mean response per seed (22.83, 22.39, 22.98)
"""
import random, heapq, sys, collections
def run(n, rho, T, jobs, warm, seed):
    rng = random.Random(seed)
    q = [collections.deque() for _ in range(n)]
    board = [0]*n
    t = 0.0
    na = rng.expovariate(rho*n); nb = T
    dep = []  # (time, server)
    arrivals = 0; done=0; tot=0.0
    while True:
        nd = dep[0][0] if dep else float('inf')
        ev = min(na, nb, nd)
        if ev == nb:
            for i in range(n): board[i] = len(q[i])
            nb += T; continue
        if ev == nd:
            _, s = heapq.heappop(dep)
            a = q[s].popleft()
            if a >= 0: done += 1; tot += nd - a
            if q[s]: heapq.heappush(dep, (nd + rng.expovariate(1.0), s))
            if arrivals >= jobs+warm and not dep: break
            continue
        if arrivals >= jobs + warm:
            na = float('inf'); continue
        arrivals += 1
        m = min(board); c = [i for i in range(n) if board[i]==m]; s = rng.choice(c)
        q[s].append(na if arrivals > warm else -1)
        if len(q[s]) == 1: heapq.heappush(dep, (na + rng.expovariate(1.0), s))
        na += rng.expovariate(rho*n)
    return tot/done
for seed in range(int(sys.argv[1]), int(sys.argv[2])):
    print(seed, round(run(100, 0.9, 10.0, 200000, 20000, seed),3), flush=True)

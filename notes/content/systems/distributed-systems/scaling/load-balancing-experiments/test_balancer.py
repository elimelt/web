"""Runs balancer.py, the listing of the note, against simulated servers and compares it with the
figures' model (data.json, a TypeScript program) and with the runs of sim/ (Go).

  python3 test_balancer.py    # about a minute

100 servers, load 0.9, exponential service of mean 1, counts copied every 10 service times.
"""
import heapq, json, os, random, sys
from balancer import Balancer

HERE = os.path.dirname(os.path.abspath(__file__))
FIGURES = os.path.join(HERE, *[".."] * 5, "src/figures/systems/distributed-systems/scaling/load-balancing")


class Forgetful(Balancer):
    """Believes the report and nothing else."""
    def load(self, server):
        return self.reported[server]


def mean_time(kind, compare, balancers=1, age=10.0, servers=100, load=0.9, jobs=100_000, seed=1):
    random.seed(seed)
    crowd = [kind(servers, compare) for _ in range(balancers)]
    queue = [[] for _ in range(servers)]  # arrival times, oldest first
    leave, copy, done, total, arrivals = [], age, 0, 0.0, 0
    now = random.expovariate(load * servers)
    while done < jobs:
        while leave and leave[0][0] <= min(now, copy):
            t, s = heapq.heappop(leave)
            came = queue[s].pop(0)
            if came is not None:
                done += 1
                total += t - came
            if queue[s]:
                heapq.heappush(leave, (t + random.expovariate(1), s))
        if copy <= now:
            for b in crowd:
                b.report([len(q) for q in queue])
            copy += age
            continue
        s = random.choice(crowd).pick()
        arrivals += 1
        queue[s].append(now if arrivals > jobs / 10 else None)
        if len(queue[s]) == 1:
            heapq.heappush(leave, (now + random.expovariate(1), s))
        now += random.expovariate(load * servers)
    return total / done


def main():
    data = json.load(open(os.path.join(FIGURES, "ages/data.json")))
    ten = data["means"][data["ages"].index(10)]
    ok = True
    def check(name, got, want):
        nonlocal ok
        fine = abs(got - want) < 0.035 * want
        ok &= fine
        print("ok  " if fine else "FAIL", f"{name}: here {got:.2f}, figure {want}")
    for d in (2, 10, 100):
        check(f"report only, compare {d}", mean_time(Forgetful, d), ten[data["compare"].index(d)][0])
    for d in (2, 100):
        for n in (1, 10):
            check(f"with own requests, compare {d}, {n} balancers", mean_time(Balancer, d, n),
                  data["shared"][f"own-{d}"][data["balancers"].index(n)][0])
    sys.exit(0 if ok else 1)


main()

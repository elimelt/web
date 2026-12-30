"""Runs balancer.py, the listing of the note, against simulated servers and compares it with the
figures' model (data.json, a TypeScript program) and with the runs of sim/ (Go).

  python3 test_balancer.py    # a few minutes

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


class Counting(Balancer):
    """Reads no reports: only its own requests that have no answer yet."""
    def report(self, held):
        if not hasattr(self, "sent"):
            super().report(held)

    def answered(self, server):
        self.sent[server] -= 1


class InTurn(Balancer):
    def pick(self):
        self.at = (getattr(self, "at", random.choice(self.servers)) + 1) % len(self.servers)
        return self.at


def mean_time(kind, compare, balancers=1, age=10.0, jobs=100_000, seeds=5):
    return sum(one_run(kind, compare, balancers, age, jobs=jobs, seed=s) for s in range(1, seeds + 1)) / seeds


def one_run(kind, compare, balancers, age, servers=100, load=0.9, jobs=100_000, seed=1):
    random.seed(seed)
    crowd = [kind(servers, compare) for _ in range(balancers)]
    queue = [[] for _ in range(servers)]  # (arrival time, balancer), oldest first
    leave, copy, done, total, arrivals = [], age, 0, 0.0, 0
    now = random.expovariate(load * servers)
    while done < jobs:
        while leave and leave[0][0] <= min(now, copy):
            t, s = heapq.heappop(leave)
            came, by = queue[s].pop(0)
            if isinstance(by, Counting):
                by.answered(s)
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
        by = random.choice(crowd)
        s = by.pick()
        arrivals += 1
        queue[s].append((now if arrivals > jobs / 10 else None, by))
        if len(queue[s]) == 1:
            heapq.heappush(leave, (now + random.expovariate(1), s))
        now += random.expovariate(load * servers)
    return total / done


LONG = 400_000  # for the cases that take longest to settle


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
        check(f"report only, compare {d}", mean_time(Forgetful, d, jobs=LONG if d == 100 else 100_000), ten[data["compare"].index(d)][0])
    for n in (1, 10):
        at = data["balancers"].index(n)
        for d in (2, 100):
            for age in (2, 10):
                check(f"report every {age} and own requests, compare {d}, {n} balancers", mean_time(Balancer, d, n, age),
                      data["added"][f"own-{d}"][data["reports"].index(age)][at][0])
            check(f"own requests only, compare {d}, {n} balancers", mean_time(Counting, d, n),
                  data["alone"][f"inflight-{d}"][at][0])
        check(f"round robin, {n} balancers", mean_time(InTurn, 1, n, jobs=LONG), data["alone"]["turn"][at][0])
    sys.exit(0 if ok else 1)


main()

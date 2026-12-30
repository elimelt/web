"""A second, slower version of the machine, written from its description and not
from model.ts. It steps through time one reference at a time and looks at the
whole past (or future) of a program for every decision.

    python3 refsim.py > ../../../../../src/figures/systems/research/design-principles/locality-principle/machine/reference.json
"""
import json
import random


class Prog:
    def __init__(self, refs, start, length, runs=1):
        self.refs, self.start, self.length = refs, start, length
        self.v = 0  # references made
        self.born = 0  # references made before this run of the program
        self.runs = runs
        self.mem = {}  # page -> (time loaded, time last used)
        self.running = False
        self.done_at = -1
        self.ready = 0
        self.next_input = None
        self.entered = 0
        self.guess = 32
        self.faults = 0
        self.asked = None  # the page a fault is fetching, until it is used
        self.stays = []

    def page(self, i):
        return self.refs[(self.start + i) % len(self.refs)]

    def ws(self, T):
        """Pages used in the last T references, with the one being fetched."""
        w = {self.page(i) for i in range(max(self.born, self.v - T), self.v)}
        return w | ({self.asked} if self.asked is not None else set())

    def idle(self, p):
        """Own references since the last use of p."""
        if p == self.asked:
            return 0
        i = self.v - 1
        while self.page(i) != p:
            i -= 1
        return self.v - i

    def ahead(self, p):
        i = self.v
        while self.page(i) != p:
            i += 1
        return i - self.v


def simulate(progs, frames, fault, burst, wait, slice_, T, policy, admission):
    now = worked = disk = turn = 0
    seed = 1

    def held():
        return sum(len(j.mem) for j in progs)

    def take_out(j):
        j.running = False
        j.guess = len(j.ws(T))
        j.mem = {}
        j.asked = None
        j.stays[-1][1] = now

    while any(j.done_at < 0 for j in progs):
        # Who may come in?
        for j in progs:
            if j.running or j.done_at >= 0:
                continue
            inside = [k for k in progs if k.running]
            if admission == "fit":
                need = sum(max(len(k.ws(T)), k.guess if k.v - k.entered < T else 0) for k in inside)
                if inside and need + j.guess > frames:
                    break
            elif len(inside) >= admission:
                break
            j.running, j.entered = True, j.v
            j.stays.append([now, -1])
            if j.next_input is None:
                j.next_input = burst
        ready = [(i - turn) % len(progs) for i, j in enumerate(progs) if j.running and j.ready <= now]
        if not ready:
            now = min(j.ready for j in progs if j.running)
            continue
        i = (min(ready) + turn) % len(progs)
        turn = (i + 1) % len(progs)
        j = progs[i]
        for _ in range(slice_):
            if j.v == j.next_input:  # only when a run has just ended here
                j.next_input += burst
                seed = (seed * 1664525 + 1013904223) % 2**32
                j.ready = now + int(wait * (0.5 + seed / 2**32))
                break
            p = j.page(j.v)
            if p not in j.mem:
                if held() == frames:
                    pages = [(k, q) for k in progs for q in sorted(k.mem)]
                    if admission == "fit":
                        old = [(k, q) for k, q in pages if k.idle(q) > T]
                        others = [k for k in progs if k.running and k is not j]
                        if old:
                            k, q = max(old, key=lambda x: x[0].idle(x[1]))
                            del k.mem[q]
                        elif others:
                            take_out(others[-1])
                        else:
                            del j.mem[max(sorted(j.mem), key=j.idle)]
                    else:
                        k, q = {
                            "lru": lambda: min(pages, key=lambda x: x[0].mem[x[1]][1]),
                            "fifo": lambda: min(pages, key=lambda x: x[0].mem[x[1]][0]),
                            "oracle": lambda: max(pages, key=lambda x: x[0].ahead(x[1])),
                        }[policy]()
                        del k.mem[q]
                j.mem[p] = (now, now)
                j.asked = p
                j.faults += 1
                disk = max(disk, now) + fault
                j.ready = disk
                break
            j.mem[p] = (j.mem[p][0], now)
            if j.asked == p:
                j.asked = None
            j.v += 1
            now += 1
            worked += 1
            if j.v == j.born + j.length and j.runs > 1:
                j.runs -= 1
                j.guess = len(j.ws(T))
                j.born = j.entered = j.v
                j.mem = {}
                break
            if j.v == j.born + j.length:
                j.done_at = now
                take_out(j)
                break
            if j.v == j.next_input:
                j.next_input += burst
                seed = (seed * 1664525 + 1013904223) % 2**32
                j.ready = now + int(wait * (0.5 + seed / 2**32))
                break
    return {"now": now, "worked": worked, "finished": [j.done_at for j in progs], "faults": [j.faults for j in progs], "stays": [j.stays for j in progs]}


def phased(rng, n, pages, size):
    """Loops and random picks inside a small set that moves now and then."""
    out = []
    while len(out) < n:
        s = rng.sample(range(pages), rng.randint(2, size))
        k = rng.randint(30, 200)
        out += [s[i % len(s)] for i in range(k)] if rng.random() < 0.5 else [rng.choice(s) for _ in range(k)]
    return out[:n]


rng = random.Random(3)
cases = []
for c in range(24):
    refs = [phased(rng, 600, rng.randint(26, 60), rng.randint(4, 26)) for _ in range(3)]
    count = rng.randint(2, 6)
    s = dict(frames=rng.randint(16, 70), fault=rng.choice([20, 60, 150]), burst=rng.randint(50, 200), input=rng.randint(40, 300), slice=rng.randint(10, 60), window=rng.randint(10, 200))
    starts = [rng.randrange(600) for _ in range(count)]
    for policy, admission in (("lru", count), ("fifo", count), ("oracle", count), ("lru", 2), ("lru", "fit")):
        progs = [Prog(refs[i % 3], starts[i], 450, 1 + c % 3) for i in range(count)]
        r = simulate(progs, s["frames"], s["fault"], s["burst"], s["input"], s["slice"], s["window"], policy, admission)
        cases.append(dict(case=c, policy=policy, admission=admission, **r))
    cases[-5].update(refs=["".join(chr(48 + p) for p in r) for r in refs], starts=starts, settings=s)
print(json.dumps(cases, separators=(",", ":")).replace('},{"case"', '},\n{"case"'))

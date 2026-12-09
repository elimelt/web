"""Independent reference for the shootdown-stepper figure.

Simulates the x86-64 Linux 6.18 TLB-shootdown rules (arch/x86/mm/tlb.c) as
per-CPU state machines: each CPU has a TLB keyed by (PCID, page), a loaded mm,
a lazy flag and, per PCID, the mm TLB generation it last caught up to.
munmap on CPU 0 clears the PTE and bumps the mm's generation, invalidates
locally, sends flush_tlb_func to every other CPU in the mm's cpumask for which
should_flush_tlb() holds (P loaded and not lazy), and returns once those have
run. CPUs skipped then load P again in CPU order; switch_mm finds their PCID
for P behind the mm's generation and flushes the whole PCID.

Writes, for all 27 starting states of CPUs 1 to 3, a snapshot of every CPU
after each action, which the figure's test compares frame by frame.

Run: python3 shootdown_reference.py > ../../../../../quartz-site/plugins/mdx/test/shootdown-stepper.fixture.json
"""
import itertools
import json

PCID = {"P": 1, "Q": 2}


class Cpu:
    def __init__(self, state):
        self.tlb = set()
        self.ctx_gen = {}
        if state in ("init", "P"):
            self.mm, self.lazy = "P", False
            self.tlb |= {(PCID["P"], "A"), (PCID["P"], "X")}
        elif state == "lazy":
            self.mm, self.lazy = "P", True
            self.tlb |= {(PCID["P"], "X")}
        else:  # runs Q, ran P before: P's PCID still cached
            self.mm, self.lazy = "Q", False
            self.tlb |= {(PCID["Q"], "B"), (PCID["P"], "X")}
        self.ctx_gen[PCID["P"]] = 1

    def invlpg(self, page):
        self.tlb.discard((PCID[self.mm], page))

    def snapshot(self):
        names = {v: k for k, v in PCID.items()}
        loaded = "lazy" if self.lazy else self.mm
        return {
            "loaded": loaded,
            "tlb": sorted(f"{names[p]}{pg}" for p, pg in self.tlb),
            "gen": self.ctx_gen[PCID["P"]],
        }


def run(states):
    mm_gen = {"P": 1}
    cpus = [Cpu("init")] + [Cpu(s) for s in states]
    cpumask = {0, 1, 2, 3}  # every CPU has run P
    frames = []
    ipis = deferred = 0

    def snap():
        frames.append({"cpus": [c.snapshot() for c in cpus], "ipis": ipis, "deferred": deferred,
                       "usable_stale": usable_stale()})

    pte_present = [True]

    def usable_stale():
        if pte_present[0]:
            return []
        return [i for i, c in enumerate(cpus) if c.mm == "P" and not c.lazy and (PCID["P"], "X") in c.tlb]

    snap()
    pte_present[0] = False
    mm_gen["P"] += 1
    snap()
    cpus[0].invlpg("X")
    cpus[0].ctx_gen[PCID["P"]] = mm_gen["P"]
    snap()

    def should_flush(c):
        return not c.lazy and c.mm == "P"

    targets = [i for i in sorted(cpumask) if i != 0 and should_flush(cpus[i])]
    skipped = [i for i in sorted(cpumask) if i != 0 and i not in targets]
    ipis, deferred = len(targets), len(skipped)
    snap()
    for i in targets:
        c = cpus[i]
        if c.ctx_gen[PCID["P"]] < mm_gen["P"]:
            c.invlpg("X")
            c.ctx_gen[PCID["P"]] = mm_gen["P"]
    snap()
    snap()  # munmap returns; no TLB changes
    for i in skipped:
        c = cpus[i]
        c.mm, c.lazy = "P", False
        if c.ctx_gen[PCID["P"]] < mm_gen["P"]:
            c.tlb = {(p, pg) for p, pg in c.tlb if p != PCID["P"]}
            c.ctx_gen[PCID["P"]] = mm_gen["P"]
        snap()
    return frames


cases = []
for states in itertools.product(["P", "lazy", "Q"], repeat=3):
    cases.append({"remotes": list(states), "frames": run(list(states))})
print(json.dumps({"generator": "shootdown_reference.py", "cases": cases}))

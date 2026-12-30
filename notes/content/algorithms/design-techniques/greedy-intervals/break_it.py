from itertools import combinations_with_replacement as multisets

def greedy(jobs, rule):
    kept = []
    for s, f in sorted(jobs, key=lambda j: rule(j, jobs)):
        if all(f <= a or b <= s for a, b in kept):
            kept.append((s, f))
    return len(kept)

def break_it(rule, most, end):
    cells = [(s, f)
             for f in range(1, end + 1)
             for s in range(f)]
    for n in range(1, most + 1):
        for jobs in multisets(cells, n):
            if greedy(jobs, rule) < best(jobs):
                return jobs

def best(jobs):
    """Every subset: leave the first job out, or keep it."""
    if not jobs:
        return 0
    (s, f), rest = jobs[0], jobs[1:]
    fits = [(a, b) for a, b in rest if b <= s or f <= a]
    return max(best(rest), 1 + best(fits))

def overlaps(job, jobs):
    """Counts the job itself too, which changes no order."""
    s, f = job
    return sum(a < f and s < b for a, b in jobs)

RULES = {
    "starts first":    lambda j, jobs: j[0],
    "shortest first":  lambda j, jobs: j[1] - j[0],
    "fewest overlaps": overlaps,
    "ends first":      lambda j, jobs: j[1],
}

if __name__ == "__main__":
    for name, rule in RULES.items():
        print(f"{name:16}", break_it(rule, most=4, end=5))

"""Two variations on one_too_many.py. About two minutes; results in variations.json.

    python3 variations.py

1. 100 companies and 101 students with random lists, except that every company ranks the last
   student last: the choice a company gets when the companies ask, and when the students ask.
2. Applicants and hospitals with one job each. An applicant ranks 20 random hospitals, or all of
   them, and a hospital ranks those who listed it, at random: the share of applicants whom the two
   runs place differently, and the share left without a job (the same people in both runs, which is
   checked).
"""
import json
import random


def ask(askers, asked):
    """Deferred acceptance on lists that may be short. Everyone asked ranks everyone who may ask."""
    place = [{x: i for i, x in enumerate(l)} for l in asked]
    nxt, hold, wait = [0] * len(askers), [-1] * len(asked), list(range(len(askers)))
    while wait:
        i = wait.pop()
        while nxt[i] < len(askers[i]):
            j = askers[i][nxt[i]]
            nxt[i] += 1
            if hold[j] < 0 or place[j][i] < place[j][hold[j]]:
                if hold[j] >= 0:
                    wait.append(hold[j])
                hold[j] = i
                break
    return hold


def newcomer_last(rng, n=100):
    C = [rng.sample(range(n), n) + [n] for _ in range(n)]
    S = [rng.sample(range(n), n) for _ in range(n + 1)]
    by_c, by_s = ask(C, S), ask(S, C)
    return (sum(C[c].index(s) + 1 for s, c in enumerate(by_c) if c >= 0) / n,
            sum(C[c].index(s) + 1 for c, s in enumerate(by_s)) / n)


def two_runs(rng, n, hospitals, k):
    A, H = [rng.sample(range(hospitals), k) for _ in range(n)], [[] for _ in range(hospitals)]
    for a, l in enumerate(A):
        for h in l:
            H[h].append(a)
    for l in H:
        rng.shuffle(l)
    by_a, by_h = ask(A, H), ask(H, A)
    job = [-1] * n
    for h, a in enumerate(by_a):
        if a >= 0:
            job[a] = h
    assert [x < 0 for x in job] == [x < 0 for x in by_h]
    return sum(x != y for x, y in zip(job, by_h)) / n, sum(x < 0 for x in job) / n


def mean(rows):
    return [round(sum(x) / len(rows), 5) for x in zip(*rows)]


if __name__ == "__main__":
    rng = random.Random(1)
    last = mean([newcomer_last(rng) for _ in range(400)])
    out = {"newcomer_last": {"runs": 400, "company_if_companies_ask": last[0], "company_if_students_ask": last[1]}, "lists_of_20": [], "full_lists": []}
    for n, runs in ((100, 1000), (1000, 300), (10000, 60)):
        differ, none = mean([two_runs(rng, n, n, 20) for _ in range(runs)])
        out["lists_of_20"].append({"applicants": n, "runs": runs, "placed_differently": differ, "without_a_job": none})
    for n, hospitals, runs in ((1000, 1000, 40), (1100, 1000, 40)):
        differ, none = mean([two_runs(rng, n, hospitals, hospitals) for _ in range(runs)])
        out["full_lists"].append({"applicants": n, "hospitals": hospitals, "runs": runs, "placed_differently": differ, "without_a_job": none})
    print(json.dumps(out, indent=1))
    with open("variations.json", "w") as f:
        json.dump(out, f, indent=1)
        f.write("\n")

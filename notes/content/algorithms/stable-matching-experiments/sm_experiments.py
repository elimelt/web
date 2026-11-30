"""Experiments for the stable matching note (notes/content/algorithms/stable-matching.mdx).

Run from this directory:

    nice -n 10 taskset -c 0,1 python3 sm_experiments.py exhaustive   # n = 3, every profile
    nice -n 10 taskset -c 0,1 python3 sm_experiments.py random       # proposals and ranks vs n
    nice -n 10 taskset -c 0,1 python3 sm_experiments.py lattice      # number of stable matchings
    nice -n 10 taskset -c 0,1 python3 sm_experiments.py correlated   # correlated preferences
    nice -n 10 taskset -c 0,1 python3 sm_experiments.py knuth        # n = 8 check of the mean count

Each part writes results_<part>.json beside this file. Python 3.13 and NumPy;
nothing is timed, so the numbers do not depend on the machine.

Conventions: agents are 0..n-1 on each side. prop[i] is proposer i's list of
receivers, best first; recv[j] is receiver j's list of proposers, best first.
Ranks are 1-based (rank 1 = first choice).
"""

from __future__ import annotations

import itertools
import json
import math
import sys
import time
from collections import deque
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent


# ---------------------------------------------------------------- core

def inverse(lists):
    """inv[a][b] = position of b in a's list (0 = best)."""
    n = len(lists)
    inv = [[0] * n for _ in range(n)]
    for a, lst in enumerate(lists):
        for pos, b in enumerate(lst):
            inv[a][b] = pos
    return inv


def gale_shapley(prop, recv, recv_inv=None, order="stack"):
    """Proposer-proposing deferred acceptance. Returns (match_p, proposals).

    match_p[i] is the receiver matched to proposer i. order picks which free
    proposer moves next ("stack" or "queue"); the output does not depend on it.
    """
    n = len(prop)
    rinv = recv_inv or inverse(recv)
    nxt = [0] * n
    holder = [-1] * n  # receiver -> proposer it holds
    free = deque(range(n))
    proposals = 0
    while free:
        i = free.pop() if order == "stack" else free.popleft()
        j = prop[i][nxt[i]]
        nxt[i] += 1
        proposals += 1
        h = holder[j]
        if h < 0:
            holder[j] = i
        elif rinv[j][i] < rinv[j][h]:
            holder[j] = i
            free.append(h)
        else:
            free.append(i)
    match_p = [0] * n
    for j, i in enumerate(holder):
        match_p[i] = j
    return match_p, proposals


def is_stable(prop_inv, recv_inv, match_p):
    n = len(match_p)
    match_r = [0] * n
    for i, j in enumerate(match_p):
        match_r[j] = i
    for i in range(n):
        mine = prop_inv[i][match_p[i]]
        for j in range(n):
            if prop_inv[i][j] < mine and recv_inv[j][i] < recv_inv[j][match_r[j]]:
                return False
    return True


def all_stable_bruteforce(prop, recv):
    pinv, rinv = inverse(prop), inverse(recv)
    return [list(p) for p in itertools.permutations(range(len(prop))) if is_stable(pinv, rinv, p)]


def all_stable_rotations(prop, recv):
    """Every stable matching, by eliminating exposed rotations from the
    proposer-optimal matching (Irving and Leather 1986) and searching the
    lattice breadth-first. Checked against all_stable_bruteforce for n <= 7."""
    n = len(prop)
    pinv, rinv = inverse(prop), inverse(recv)
    m0, _ = gale_shapley(prop, recv, rinv)
    seen = {tuple(m0)}
    frontier = deque([m0])
    while frontier:
        m = frontier.popleft()
        mr = [0] * n
        for i, j in enumerate(m):
            mr[j] = i
        # s(i): first receiver after m[i] on i's list that prefers i to its partner
        nxt = [-1] * n
        for i in range(n):
            for pos in range(pinv[i][m[i]] + 1, n):
                j = prop[i][pos]
                if rinv[j][i] < rinv[j][mr[j]]:
                    nxt[i] = j
                    break
        # rotations are the cycles of i -> partner of s(i)
        state = [0] * n  # 0 new, 1 on path, 2 done
        for start in range(n):
            path = []
            i = start
            while i >= 0 and state[i] == 0:
                state[i] = 1
                path.append(i)
                i = mr[nxt[i]] if nxt[i] >= 0 else -1
            if i >= 0 and state[i] == 1:
                cyc = path[path.index(i):]
                new = list(m)
                for a in cyc:
                    new[a] = nxt[a]
                t = tuple(new)
                if t not in seen:
                    seen.add(t)
                    frontier.append(new)
            for a in path:
                state[a] = 2
    return [list(t) for t in seen]


def harmonic(n):
    return sum(1.0 / k for k in range(1, n + 1))


# ---------------------------------------------------------------- n = 3, every profile

def exhaustive():
    n = 3
    perms = list(itertools.permutations(range(n)))
    t0 = time.time()
    hist = {}
    zero_top_pairs = 0
    zero_top_profiles = 0
    max_props = 0
    gs_is_proposer_optimal = True
    gs_is_receiver_pessimal = True
    profiles = 0
    differs = 0
    recv_gain_profiles = 0
    prop_gain = 0
    for P in itertools.product(perms, repeat=n):
        prop = [list(p) for p in P]
        pinv = inverse(prop)
        for R in itertools.product(perms, repeat=n):
            recv = [list(r) for r in R]
            rinv = inverse(recv)
            profiles += 1
            stable = all_stable_bruteforce(prop, recv)
            hist[len(stable)] = hist.get(len(stable), 0) + 1
            m, props = gale_shapley(prop, recv, rinv)
            max_props = max(max_props, props)
            assert props == sum(pinv[i][m[i]] + 1 for i in range(n))
            # proposer-optimal and receiver-pessimal against every stable matching
            for s in stable:
                for i in range(n):
                    if pinv[i][s[i]] < pinv[i][m[i]]:
                        gs_is_proposer_optimal = False
                mr = {j: i for i, j in enumerate(m)}
                sr = {j: i for i, j in enumerate(s)}
                for j in range(n):
                    if rinv[j][sr[j]] > rinv[j][mr[j]]:
                        gs_is_receiver_pessimal = False
            if len(stable) > 1:
                differs += 1
            any_zero = False
            for s in stable:
                sr = {j: i for i, j in enumerate(s)}
                tops = sum(prop[i][0] == s[i] for i in range(n)) + sum(recv[j][0] == sr[j] for j in range(n))
                if tops == 0:
                    zero_top_pairs += 1
                    any_zero = True
            zero_top_profiles += any_zero
            # manipulation: can one receiver gain by submitting another list?
            mr = {j: i for i, j in enumerate(m)}
            gain = False
            for j in range(n):
                for alt in perms:
                    if list(alt) == recv[j]:
                        continue
                    r2 = list(recv)
                    r2[j] = list(alt)
                    m2, _ = gale_shapley(prop, r2)
                    got = m2.index(j)
                    if rinv[j][got] < rinv[j][mr[j]]:
                        gain = True
                        break
                if gain:
                    break
            recv_gain_profiles += gain
            # can one proposer gain by lying? (Dubins-Freedman: never)
            for i in range(n):
                for alt in perms:
                    if list(alt) == prop[i]:
                        continue
                    p2 = list(prop)
                    p2[i] = list(alt)
                    m2, _ = gale_shapley(p2, recv, rinv)
                    if pinv[i][m2[i]] < pinv[i][m[i]]:
                        prop_gain += 1
    out = {
        "n": n,
        "profiles": profiles,
        "stable_count_histogram": {str(k): v for k, v in sorted(hist.items())},
        "profiles_with_more_than_one_stable": differs,
        "pairs_profile_stable_matching_with_no_top_choice": zero_top_pairs,
        "profiles_with_a_stable_matching_with_no_top_choice": zero_top_profiles,
        "max_proposals": max_props,
        "bound_n2_minus_n_plus_1": n * n - n + 1,
        "gs_proposer_optimal_in_every_profile": gs_is_proposer_optimal,
        "gs_receiver_pessimal_in_every_profile": gs_is_receiver_pessimal,
        "profiles_where_some_receiver_gains_by_misreporting": recv_gain_profiles,
        "proposer_misreports_that_gain": prop_gain,
        "seconds": round(time.time() - t0, 1),
    }
    return out


# ---------------------------------------------------------------- random preferences

def gs_lazy(n, rng):
    """Deferred acceptance on uniformly random preferences, revealed lazily
    (principle of deferred decisions). A proposer's next choice is uniform
    over receivers it has not proposed to; a receiver scores each proposer
    with an independent U(0,1) the first time it proposes. At the end a
    receiver's rank of its partner is 1 + (seen proposers scored higher)
    + Binomial(unseen, 1 - partner's score), which has the exact
    distribution of the rank under a uniformly random list."""
    tried = [set() for _ in range(n)]
    score = [dict() for _ in range(n)]
    holder = [-1] * n
    free = list(range(n))
    proposals = 0
    randint = rng.integers
    rand = rng.random
    while free:
        i = free.pop()
        t = tried[i]
        while True:
            j = int(randint(n))
            if j not in t:
                break
        t.add(j)
        proposals += 1
        u = float(rand())
        score[j][i] = u
        h = holder[j]
        if h < 0:
            holder[j] = i
        elif u > score[j][h]:
            holder[j] = i
            free.append(h)
        else:
            free.append(i)
    prop_rank = [len(t) for t in tried]  # proposer i's partner is its len(t)-th choice
    recv_rank = []
    for j in range(n):
        h = holder[j]
        uh = score[j][h]
        above = sum(1 for v in score[j].values() if v > uh)
        unseen = n - len(score[j])
        recv_rank.append(1 + above + int(rng.binomial(unseen, 1.0 - uh)))
    return proposals, prop_rank, recv_rank


def gs_explicit(n, rng):
    prop = [list(rng.permutation(n)) for _ in range(n)]
    recv = [list(rng.permutation(n)) for _ in range(n)]
    rinv = inverse(recv)
    m, props = gale_shapley(prop, recv, rinv)
    pinv = inverse(prop)
    prop_rank = [pinv[i][m[i]] + 1 for i in range(n)]
    recv_rank = [0] * n
    for i, j in enumerate(m):
        recv_rank[j] = rinv[j][i] + 1
    return props, prop_rank, recv_rank


def summarize(vals):
    a = np.asarray(vals, dtype=float)
    return {"mean": float(a.mean()), "sd": float(a.std(ddof=1)) if len(a) > 1 else 0.0,
            "p05": float(np.percentile(a, 5)), "p50": float(np.median(a)), "p95": float(np.percentile(a, 95))}


def random_prefs():
    t0 = time.time()
    rows = []
    plan = [(10, 400), (30, 400), (100, 200), (300, 200), (1000, 100), (3000, 60),
            (10000, 40), (30000, 20), (100000, 10)]
    for n, seeds in plan:
        P, PR, RR, maxPR = [], [], [], []
        for seed in range(seeds):
            rng = np.random.default_rng([2026, n, seed])
            p, pr, rr = gs_lazy(n, rng)
            P.append(p)
            PR.append(sum(pr) / n)
            RR.append(sum(rr) / n)
            maxPR.append(max(pr))
        Hn = harmonic(n)
        row = {"n": n, "seeds": seeds, "H_n": Hn, "nH_n": n * Hn, "n_over_ln_n": n / math.log(n),
               "knuth_upper_(n-1)H_n+1": (n - 1) * Hn + 1,
               "proposals": summarize(P),
               "proposals_over_nHn": summarize([p / (n * Hn) for p in P]),
               "proposer_mean_rank": summarize(PR),
               "receiver_mean_rank": summarize(RR),
               "receiver_mean_rank_over_n_over_ln_n": summarize([r / (n / math.log(n)) for r in RR]),
               "product_mean_ranks_over_n": summarize([a * b / n for a, b in zip(PR, RR)]),
               "worst_proposer_rank": summarize(maxPR)}
        rows.append(row)
        print(n, round(row["proposals_over_nHn"]["mean"], 4), round(row["proposer_mean_rank"]["mean"], 3),
              round(row["receiver_mean_rank"]["mean"], 2), round(time.time() - t0, 1), flush=True)
    # cross-check the lazy sampler against explicit random lists
    check = []
    for n, seeds in [(30, 400), (300, 100), (1000, 40)]:
        lz = [gs_lazy(n, np.random.default_rng([7, n, s])) for s in range(seeds)]
        ex = [gs_explicit(n, np.random.default_rng([8, n, s])) for s in range(seeds)]
        check.append({"n": n, "seeds": seeds,
                      "lazy_proposals": summarize([x[0] for x in lz]),
                      "explicit_proposals": summarize([x[0] for x in ex]),
                      "lazy_receiver_mean_rank": summarize([sum(x[2]) / n for x in lz]),
                      "explicit_receiver_mean_rank": summarize([sum(x[2]) / n for x in ex])})
    return {"rows": rows, "lazy_vs_explicit": check, "seconds": round(time.time() - t0, 1)}


# ---------------------------------------------------------------- number of stable matchings

def lattice():
    t0 = time.time()
    # correctness of the rotation enumerator against brute force
    agree = 0
    for seed in range(300):
        rng = np.random.default_rng([11, seed])
        n = 3 + seed % 5
        prop = [list(rng.permutation(n)) for _ in range(n)]
        recv = [list(rng.permutation(n)) for _ in range(n)]
        a = sorted(map(tuple, all_stable_rotations(prop, recv)))
        b = sorted(map(tuple, all_stable_bruteforce(prop, recv)))
        assert a == b, (seed, a, b)
        agree += 1
    rows = []
    for n, seeds in [(8, 2000), (16, 1000), (32, 500), (64, 200), (128, 100), (256, 40)]:
        counts = []
        for seed in range(seeds):
            rng = np.random.default_rng([13, n, seed])
            prop = [list(rng.permutation(n)) for _ in range(n)]
            recv = [list(rng.permutation(n)) for _ in range(n)]
            counts.append(len(all_stable_rotations(prop, recv)))
        c = np.array(counts)
        rows.append({"n": n, "seeds": seeds, "count": summarize(counts),
                     "sem": float(c.std(ddof=1) / math.sqrt(len(c))),
                     "unique_fraction": float((c == 1).mean()), "max": int(c.max()),
                     "pittel_e^-1_n_ln_n": n * math.log(n) / math.e})
        print("lattice", n, rows[-1]["count"]["mean"], round(time.time() - t0, 1), flush=True)
    return {"bruteforce_agreement_instances": agree, "rows": rows, "seconds": round(time.time() - t0, 1)}


# ---------------------------------------------------------------- correlated preferences

def correlated():
    """u[a][b] = sqrt(rho) * q[b] + sqrt(1 - rho) * e[a][b], with q and e i.i.d.
    N(0,1); each agent ranks the other side by u. Both sides use the same rho."""
    t0 = time.time()
    rows = []
    for n, seeds in [(64, 100), (512, 30)]:
        for rho in [0.0, 0.25, 0.5, 0.75, 0.9, 0.99, 1.0]:
            P, cnt, moved = [], [], []
            for seed in range(seeds):
                rng = np.random.default_rng([17, n, int(rho * 1000), seed])
                def lists():
                    q = rng.standard_normal(n)
                    e = rng.standard_normal((n, n))
                    u = math.sqrt(rho) * q[None, :] + math.sqrt(1 - rho) * e
                    return [list(map(int, row)) for row in np.argsort(-u, axis=1, kind="stable")]
                prop, recv = lists(), lists()
                m, props = gale_shapley(prop, recv)
                P.append(props)
                # receiver-proposing run gives the receiver-optimal matching
                mrecv, _ = gale_shapley(recv, prop)
                mr_as_p = [0] * n
                for j, i in enumerate(mrecv):
                    mr_as_p[i] = j
                moved.append(sum(a != b for a, b in zip(m, mr_as_p)) / n)
                if n <= 64:
                    cnt.append(len(all_stable_rotations(prop, recv)))
            row = {"n": n, "rho": rho, "seeds": seeds,
                   "proposals_over_nHn": summarize([p / (n * harmonic(n)) for p in P]),
                   "proposals_over_n(n+1)/2": summarize([p / (n * (n + 1) / 2) for p in P]),
                   "fraction_with_different_partner_in_the_two_extremes": summarize(moved)}
            if cnt:
                row["stable_matchings"] = summarize(cnt)
            rows.append(row)
            print("corr", n, rho, round(row["proposals_over_nHn"]["mean"], 3), round(time.time() - t0, 1), flush=True)
    return {"rows": rows, "seconds": round(time.time() - t0, 1)}


# ---------------------------------------------------------------- Knuth's integral

def knuth():
    """Mean number of stable matchings for n = 8 from Knuth's integral,
    E[count] = n! * E[prod_{i != j} (1 - x_i y_j)] with x, y uniform on [0,1]^n,
    estimated by Monte Carlo; an independent check of the enumeration. The
    estimator's variance explodes for n >= 16, so only n = 8 is reported."""
    t0 = time.time()
    n = 8
    rng = np.random.default_rng([19, n])
    vals = []
    for _ in range(200):
        x = rng.random((20000, n))
        y = rng.random((20000, n))
        L = np.log1p(-x[:, :, None] * y[:, None, :])
        idx = np.arange(n)
        L[:, idx, idx] = 0.0
        vals.append(np.exp(L.sum(axis=(1, 2)) + math.lgamma(n + 1)))
    v = np.concatenate(vals)
    return {"n": n, "samples": int(v.size), "mean_count": float(v.mean()),
            "standard_error": float(v.std(ddof=1) / math.sqrt(v.size)), "seconds": round(time.time() - t0, 1)}


if __name__ == "__main__":
    part = sys.argv[1]
    fn = {"exhaustive": exhaustive, "random": random_prefs, "lattice": lattice, "correlated": correlated, "knuth": knuth}[part]
    res = fn()
    res["python"] = sys.version.split()[0]
    res["numpy"] = np.__version__
    (HERE / f"results_{part}.json").write_text(json.dumps(res, indent=1) + "\n")
    print(json.dumps({k: v for k, v in res.items() if k != "rows"}, indent=1)[:3000])

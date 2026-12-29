"""Every count on the stable matching page that isn't a simulation. About two minutes.

    python3 checks.py

Companies and students are 0..n-1, a list is favorite first, and a matching m
gives company c the student m[c]. deferred.py is the listing on the page; the
stable matchings it is compared with come from trying every pairing.
"""
import itertools
import random
from collections import deque

from deferred import match


def places(lists):
    return [[l.index(x) for x in range(len(l))] for l in lists]


def unhappy(cp, sp, m):
    n = len(m)
    inv = [m.index(s) for s in range(n)]
    return [(c, s) for c in range(n) for s in range(n)
            if cp[c][s] < cp[c][m[c]] and sp[s][c] < sp[s][inv[s]]]


def stable(C, S):
    cp, sp = places(C), places(S)
    return [m for m in itertools.permutations(range(len(C))) if not unhappy(cp, sp, m)]


def run(C, S, pick=lambda k: k - 1):
    """The same rule once more, keeping the refusals; pick says who asks next."""
    sp, nxt, hold, wait = places(S), [0] * len(C), {}, list(range(len(C)))
    refused, asks = set(), 0
    while wait:
        c = wait.pop(pick(len(wait)))
        s = C[c][nxt[c]]
        nxt[c] += 1
        asks += 1
        other = hold.get(s)
        if other is None:
            hold[s] = c
            continue
        win, lose = (c, other) if sp[s][c] < sp[s][other] else (other, c)
        hold[s] = win
        refused.add((lose, s))
        wait.append(lose)
    return tuple(sorted(hold, key=hold.get)), refused, asks


def listing(C, S):
    held = match(dict(enumerate(C)), dict(enumerate(S)))
    return tuple(sorted(held, key=held.get))


def settle(m, pair):
    """The pair goes off together, and the two left behind pair up."""
    c, s = pair
    m = list(m)
    m[m.index(s)], m[c] = m[c], s
    return tuple(m)


def reachable(C, S, start):
    cp, sp = places(C), places(S)
    seen, todo = {start}, deque([start])
    while todo:
        m = todo.popleft()
        for p in unhappy(cp, sp, m):
            if (t := settle(m, p)) not in seen:
                seen.add(t)
                todo.append(t)
    return seen


def loop():
    C = [[0, 2, 1, 3], [1, 3, 2, 0], [2, 0, 3, 1], [3, 1, 0, 2]]
    S = [[1, 3, 0, 2], [2, 0, 1, 3], [3, 1, 2, 0], [0, 2, 3, 1]]
    cp, sp = places(C), places(S)
    ok = set(stable(C, S))
    P = list(itertools.permutations(range(4)))
    never = [m for m in P if not reachable(C, S, m) & ok]
    start = (0, 3, 1, 2)
    print("stable", len(ok), "| never settle", len(never), "of", len(P))
    print("start", start, "unhappy", unhappy(cp, sp, start), "can reach", len(reachable(C, S, start)))
    ring = [m for m in never if len(reachable(C, S, m)) == 8]
    print("in the loop", len(ring), "unhappy pairs in each", {len(unhappy(cp, sp, m)) for m in ring})
    print("companies ask:", run(C, S))

    # If the two left behind stay single, does some order of moves end well?
    def free_moves(m):
        inv = {s: c for c, s in enumerate(m) if s is not None}
        for c in range(4):
            for s in range(4):
                if m[c] != s and (m[c] is None or cp[c][s] < cp[c][m[c]]) and (s not in inv or sp[s][c] < sp[s][inv[s]]):
                    yield tuple(s if i == c else None if x == s else x for i, x in enumerate(m))
    worst = 0
    for m in P:
        dist, todo = {m: 0}, deque([m])
        while todo:
            a = todo.popleft()
            nxt = list(free_moves(a))
            if not nxt:
                worst = max(worst, dist[a])
                break
            for t in nxt:
                if t not in dist:
                    dist[t] = dist[a] + 1
                    todo.append(t)
        else:
            raise SystemExit("stuck")
    print("left behind stay single: every start can end, in at most", worst, "moves")


def three():
    P = list(itertools.permutations(range(3)))
    none_first = second = middle = traps = students = profiles = company = most = 0
    for C in itertools.product(P, repeat=3):
        cp = places(C)
        for S in itertools.product(P, repeat=3):
            sp = places(S)
            ok = stable(C, S)
            m, refused, asks = run(C, S)
            by_students = run(S, C)[0]
            other_end = tuple(by_students.index(c) for c in range(3))
            most = max(most, asks)
            assert m == listing(C, S) and m in ok
            assert not any(x[c] == s for x in ok for c, s in refused)
            for x in ok:
                assert all(cp[c][m[c]] <= cp[c][x[c]] for c in range(3))
                assert all(sp[s][m.index(s)] >= sp[s][x.index(s)] for s in range(3))
                ranks = [cp[c][x[c]] for c in range(3)] + [sp[s][x.index(s)] for s in range(3)]
                if min(ranks) > 0:
                    none_first += 1
                    second += set(ranks) == {1}
                    middle += len(ok) == 3 and x not in (m, other_end)
            traps += any(not reachable(C, S, x) & set(ok) for x in P)
            some = False
            for s in range(3):
                best = min(sp[s][x.index(s)] for x in ok)
                for lie in P:
                    T = list(S)
                    T[s] = lie
                    r = run(C, T)[0]
                    if sp[s][r.index(s)] < sp[s][m.index(s)]:
                        some = True
                        students += 1
                        assert sp[s][r.index(s)] == best and r in ok
            profiles += some
            for c in range(3):
                for lie in P:
                    T = list(C)
                    T[c] = lie
                    company += cp[c][run(T, S)[0][c]] < cp[c][m[c]]
    print("n=3, all 46,656: no first choice for anyone", none_first, "all second", second, "middle one", middle)
    print("  with a trap", traps, "| most asks", most, "| a student can gain in", profiles, "| lies that help a company", company)


def gamble():
    """The lie on the page, C3 C2 C1 for C3 C1 C2, against every set of lists the other five can have."""
    P, true = list(itertools.permutations(range(3))), (2, 0, 1)
    for lie in P:
        help_, hurt = 0, 0
        for C in itertools.product(P, repeat=3):
            for others in itertools.product(P, repeat=2):
                honest, got = (true.index(run(C, (first, *others))[0].index(0)) for first in (true, lie))
                help_ += got < honest
                hurt += got > honest
        print("S1 hands in", [c + 1 for c in lie], "| of 7,776 helps in", help_, "hurts in", hurt)

    # Two stable matchings, and on each side somebody whose lie leaves only the one it prefers.
    C, S = [(0, 1, 2), (0, 1, 2), (1, 0, 2)], [true, (0, 2, 1), (0, 1, 2)]
    print("stable for the true lists", stable(C, S), "| after S1's lie", stable(C, [(2, 1, 0), *S[1:]]),
          "| after C1's lie S1 S3 S2", stable([(0, 2, 1), *C[1:]], S))


def four():
    P, rng, none_first = list(itertools.permutations(range(4))), random.Random(3), 0
    for _ in range(100_000):
        C, S = ([rng.choice(P) for _ in range(4)] for _ in range(2))
        m = listing(C, S)
        none_first += all(C[c][0] != m[c] and S[m[c]][0] != c for c in range(4))
    print("n=4: the run gives nobody a first choice in", none_first, "of 100,000")
    for _ in range(3000):
        C, S = ([rng.choice(P) for _ in range(4)] for _ in range(2))
        ok, first = stable(C, S), run(C, S)
        assert not any(x[c] == s for x in ok for c, s in first[1])
        assert all(run(C, S, rng.randrange) == first for _ in range(10))
        assert listing(C, S) == first[0]
    print("n=4: 3,000 cases, 10 random orders each: same refusals, same result, none in a stable matching")


if __name__ == "__main__":
    loop()
    gamble()
    four()
    three()

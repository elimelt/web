"""The counts printed in the note on skip lists and treaps. No timing.
    python3 search_counts.py > search_counts.txt     (about a minute, needs numpy)
1. exact expected comparisons and different keys read, for a million keys
2. the same against simulated lists of 2,000 keys
3. what is left of a search after the tallest keys are deleted
4. a treap that loses its highest keys except for a staircase
5. the nodes that one insertion into a treap copies
"""
import random
import statistics as st
import sys
from bisect import bisect_left
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).parent))  # python3 -I leaves it out
import treap


def exact(n, p, levels=60):
    """Mean over all n keys of the expected comparisons and different keys read by a successful search.
    m - 1 keys are smaller than the target, r = n - m + 1 are not. On the list of keys taller than i, the search
    moves (1-p)/p * (1 - (1-p**(i+1))**(m-1)) times and is stopped with probability 1 - (1-p**i)**r. The key that
    stops it has not been read before if its height is exactly i + 1, which has probability 1 - p."""
    m = np.arange(1, n + 1)
    cmps = np.ones(n)
    keys = np.zeros(n)
    for i in range(levels):
        moves = (1 - p) / p * -np.expm1((m - 1) * np.log1p(-(p ** (i + 1))))
        stop = np.ones(n) if i == 0 else -np.expm1((n - m + 1) * np.log1p(-(p**i)))
        cmps += moves + stop
        keys += moves + (1 - p) * stop
    return cmps.mean(), keys.mean()


def tied(n, p, levels=60):
    """Mean depth of the tree that shape() in treap.py gives for these heights: 1 for the key itself, and for each
    distance d the chances that the key d places to the left is at least as tall as all d others in the stretch, or
    that the key d places to the right is taller than all of them."""
    d = np.arange(1, n)
    above = np.zeros(n - 1)
    for h in range(1, levels):
        above += (1 - p) * p ** (h - 1) * np.exp(d * np.log1p(-(p**h)))
        if h > 1:
            above += (1 - p) * p ** (h - 1) * np.exp(d * np.log1p(-(p ** (h - 1))))
    return 1 + float(((n - d) * above).sum()) / n


def heights(n, p, r):
    out = []
    for _ in range(n):
        h = 1
        while r.random() < p:
            h += 1
        out.append(h)
    return out


def walk(h):
    """Builds the lists with pointers and searches for every key: mean comparisons, mean different keys read."""
    n, top = len(h), max(h)
    after = [[None] * top for _ in range(n + 1)]
    last = [None] * top
    for i in range(n - 1, -1, -1):
        for l in range(h[i]):
            after[i + 1][l] = last[l]
            last[l] = i
    after[0] = last
    cmps = read = 0
    for k in range(n):
        at, seen = 0, set()
        for l in range(top - 1, -1, -1):
            while after[at][l] is not None:
                cmps += 1
                seen.add(after[at][l])
                if after[at][l] >= k:
                    break
                at = after[at][l] + 1
        cmps += 1
        read += len(seen)
    return cmps / n, read / n


def quick(h):
    """The same mean comparisons without pointers: the moves to a target are the keys before it that nothing in
    between is taller than; one stop per level that some key from the target on reaches; one test for equality."""
    count, seen, moves = 0, [0] * (max(h) + 1), []
    for v in h:
        moves.append(count)
        for q in range(v):
            count -= seen[q]
            seen[q] = 0
        seen[v] += 1
        count += 1
    tallest = total = 0
    for i in range(len(h) - 1, -1, -1):
        tallest = max(tallest, h[i])
        total += moves[i] + tallest + 1
    return total / len(h)


def treap_mean(pri):
    """Mean depth, the root at 1: the keys seen from i as a new highest, to the left and to the right."""
    def seen(ps):
        stack, out = [], []
        for v in ps:
            while stack and stack[-1] < v:
                stack.pop()
            out.append(len(stack))
            stack.append(v)
        return sum(out)
    return 1 + (seen(pri) + seen(pri[::-1])) / len(pri)


def rise(xs):
    """Places of one longest run of numbers that rise from left to right."""
    tail, end, before = [], [], []
    for i, x in enumerate(xs):
        j = bisect_left(tail, x)
        tail[j : j + 1], end[j : j + 1] = [x], [i]
        before.append(end[j - 1] if j else -1)
    run, i = [], end[-1]
    while i >= 0:
        run.append(i)
        i = before[i]
    return run


def staircase(pri, m):
    """What is left when the m highest priorities go, except for a longest rise among them."""
    cut = sorted(pri)[-m]
    high = [i for i, x in enumerate(pri) if x >= cut]
    stairs = {high[i] for i in rise([pri[i] for i in high])}
    return [x for i, x in enumerate(pri) if x < cut or i in stairs]


def new_nodes(n, r):
    """Nodes that one insertion into a treap of n keys makes, the new key's included."""
    tree = None
    for k in r.sample(range(n), n):
        tree = treap.insert(tree, 2 * k, r.random())
    def nodes(t):
        return {id(t): t} | nodes(t.left) | nodes(t.right) if t else {}
    old = nodes(tree)
    return st.mean(len(nodes(treap.insert(tree, 2 * r.randrange(n + 1) - 1, r.random())).keys() - old.keys()) for _ in range(200))


def main():
    r = random.Random(1)
    n = 10**6
    for p in (0.5, 0.25):
        print("n=%d p=%.2f: %.2f comparisons, %.2f different keys, %.2f pointers a key" % (n, p, *exact(n, p), 1 / (1 - p)))
    H = float(np.sum(1.0 / np.arange(1, n + 1)))
    print("n=%d treap: mean depth %.2f; balanced tree %.2f" % (n, 2 * (1 + 1 / n) * H - 3, sum(d * min(2 ** (d - 1), n - 2 ** (d - 1) + 1) for d in range(1, 21)) / n))
    for p in (0.5, 0.25):
        sims = [walk(heights(2000, p, r)) for _ in range(150)]
        print("n=2000 p=%.2f: exact %.2f and %.2f, 150 lists %.2f and %.2f" % (p, *exact(2000, p), st.mean(s[0] for s in sims), st.mean(s[1] for s in sims)))
    for _ in range(200):
        h = heights(60, 0.5, r)
        assert abs(quick(h) - walk(h)[0]) < 1e-9
    for p in (0.5, 0.25):
        print("n=%d p=%.2f: the tree with the same heights has mean depth %.2f" % (10**6, p, tied(10**6, p)))
    n = 20000
    for limit in (99, 4, 2, 1):
        kept, lists, treaps = [], [], []
        for _ in range(20):
            h = [x for x in heights(n, 0.5, r) if x <= limit]
            pri = [r.random() for _ in range(n)]
            cut = sorted(pri)[len(h) - 1]
            kept.append(len(h) / n)
            lists.append(quick(h))
            treaps.append(treap_mean([x for x in pri if x <= cut]))
        print("n=%d without heights above %d: %.1f%% deleted, skip list %.1f comparisons, treap without as many of its highest %.1f" % (n, limit, 100 * (1 - st.mean(kept)), st.mean(lists), st.mean(treaps)))
    for n, times in ((20000, 20), (10**6, 8)):
        got = []
        for _ in range(times):
            pri = [r.random() for _ in range(n)]
            h = heights(n, 0.5, r)
            left, low = staircase(pri, n // 16), [x for x in h if x <= 4]
            got.append((treap_mean(pri), treap_mean(left), 100 - 100 * len(left) / n, quick(h), quick(low), 100 - 100 * len(low) / n))
        print("n=%d: treap %.1f, leaving a staircase %.1f (%.1f%% deleted); skip list %.1f, without heights above 4 %.1f (%.1f%% deleted)" % (n, *map(st.mean, zip(*got))))
    n = 1000
    sims = [new_nodes(n, r) for _ in range(20)]
    path = lambda n: 2 * sum(1 / k for k in range(1, n + 2)) - 2
    print("an insertion makes %.1f nodes at n=%d; mean path to a missing key and the new node %.1f, at n=10^6 %.1f" % (st.mean(sims), n, path(n) + 1, path(10**6) + 1))


if __name__ == "__main__":
    main()

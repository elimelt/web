"""Counts for the page, on the five-letter word graph. No timing; seeds are fixed.

  python3 count_words.py words_alpha.txt > results/count_words.txt

The word list is dwyl/english-words at commit 20f5cc9; five-letter-words.txt
holds the words that count. Takes about a minute. seeds.py runs more seeds.
"""
import random
import sys
from collections import Counter, deque

from components import Components, label
from graphs import words

n, edges = words(sys.argv[1])
m = len(edges)
with open(sys.argv[1]) as f:
    names = sorted({w.strip() for w in f if len(w.strip()) == 5 and w.strip().isalpha()})
index = {w: i for i, w in enumerate(names)}
adj = [[] for _ in names]
for u, v in edges:
    adj[u].append(v)
    adj[v].append(u)

comp = label(adj)
sizes = Counter(Counter(comp).values())
print(f"{n} words, {m} edges, {sum(sizes.values())} components, by size {sorted(sizes.items(), reverse=True)}")
print("visits if every vertex starts a search:", sum(c * s * s for s, c in sizes.items()))
print("alone:", [w for w in ("pizza", "opera", "extra", "ultra", "igloo", "equal") if not adj[index[w]]])


def ladder(a, z):
    came = {index[a]: None}
    queue = deque(came)
    while queue:
        u = queue.popleft()
        for v in adj[u]:
            if v not in came:
                came[v] = u
                queue.append(v)
    way, x = [], index[z]
    while x is not None:
        way.append(names[x])
        x = came[x]
    return way[::-1]


for pair in ("bread toast", "black white", "night light", "small large", "river ocean", "happy angry", "north south"):
    way = ladder(*pair.split())
    print(f"{way[0]} to {way[-1]}, {len(way) - 1} steps:", " ".join(way))
print("adele, not in the list, is one letter from", ", ".join(
    f"{w} ({sum(c == comp[index[w]] for c in comp)})"
    for w in names if sum(x != y for x, y in zip(w, "adele")) == 1), "(component sizes)")


def deepest_recursion():
    """Frames a recursive depth-first search would hold at once, over all starts."""
    seen, deepest = [False] * n, 0
    for s in range(n):
        if seen[s]:
            continue
        seen[s] = True
        stack = [iter(adj[s])]
        while stack:
            deepest = max(deepest, len(stack))
            for v in stack[-1]:
                if not seen[v]:
                    seen[v] = True
                    stack.append(iter(adj[v]))
                    break
            else:
                stack.pop()
    return deepest


print("depth-first search, deepest recursion:", deepest_recursion())


def run(rule, order, seed=0):
    rnd = random.Random(seed)
    parent, size = list(range(n)), [1] * n
    number = [rnd.random() for _ in range(n)]
    steps = renamed = alone = onto = 0
    for u, v in order:
        ends = []
        for x in (u, v):
            while parent[x] != x:
                x = parent[x]
                steps += 1
            ends.append(x)
        a, b = ends
        if a == b:
            continue
        flip = {
            "first under second": False,
            "smaller under larger": size[a] > size[b],
            "coin": rule == "coin" and rnd.random() < 0.5,
            "numbers": number[a] > number[b],
        }[rule]
        if flip:
            a, b = b, a
        parent[a] = b
        renamed += size[a]
        alone += min(size[a], size[b]) == 1 < max(size[a], size[b])
        onto += size[b] == 1 < size[a]
        size[b] += size[a]
    depths = []
    for x in range(n):
        d = 0
        while parent[x] != x:
            x = parent[x]
            d += 1
        depths.append(d)
    assert renamed == sum(depths)
    joins = sum(p != v for v, p in enumerate(parent))
    print(f"{rule:<21} seed {seed}: {steps / 2 / m:9.2f} steps per find, height {max(depths):>5}, "
          f"joins {joins}, cycles {m - joins}, renames in all {renamed}, a single word and a larger set {alone}, the larger put under {onto}")


print("\nsorted edges")
run("first under second", edges)
run("smaller under larger", edges)
for seed in (1, 2, 3, 4):
    run("coin", edges, seed)
for seed in (1, 2, 3, 4):
    run("numbers", edges, seed)
print("\nshuffled edges, then each edge turned round at random as well")
for seed in (1, 2):
    rnd = random.Random(seed)
    mixed = edges[:]
    rnd.shuffle(mixed)
    run("first under second", mixed, seed)
    run("smaller under larger", mixed, seed)
    run("first under second", [(u, v) if rnd.random() < 0.5 else (v, u) for u, v in mixed], seed)

c = Components(n)
assert sum(c.join(u, v) for u, v in edges) == n - sum(sizes.values())

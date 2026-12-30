"""The chain that collide.py walks: a small one for the drawing, and what the walk costs.

python3 chain.py > chain.txt      (about two minutes; also writes chain.json, which the figure's test reads)
"""
import json
from hashlib import sha1
from math import sqrt
from statistics import mean, stdev

calls = 0


def cut(text, digits):
    global calls
    calls += 1
    return sha1(b"blob %d\0%s" % (len(text), text.encode())).hexdigest()[:digits]


def walk(start, digits, prefix=""):
    """The program collide.py, with its steps counted."""
    global calls
    calls = 0
    name = lambda text, digits: cut(prefix + text, digits)
    slow = name(start, digits)
    fast = name(slow, digits)
    first = 1
    while slow != fast:
        slow = name(slow, digits)
        fast = name(name(fast, digits), digits)
        first += 1
    met = slow
    slow = start
    second = 0
    while slow != fast:
        files = slow, fast
        slow, fast = name(slow, digits), name(fast, digits)
        second += 1
    return {"files": files, "name": slow, "met": met, "first": first, "second": second, "hashes": calls}


# The drawing: every name of the chain, found by storing them all.
chain = ["notes"]
while (x := cut(chain[-1], 2)) not in chain:
    chain.append(x)
entrance = chain.index(x)
small = walk("notes", 2)
assert small["files"] == (chain[entrance - 1], chain[-1]) and small["name"] == x == chain[entrance]
assert small["met"] == chain[small["first"]] and small["second"] == entrance
print("two digits from 'notes':", " ".join(chain), "and then", x, "again")
print(small)
with open("chain.json", "w") as f:
    json.dump({"chain": chain, "entrance": entrance, "met": small["met"]}, f)


def average_hashes(N):
    """Exact average for a random map: the chain has m different names, and the next one equals the t-th."""
    total, differ = 0.0, 1.0
    for m in range(1, N + 1):
        differ *= (N - m + 1) / N
        if differ < 1e-15:
            break
        for t in range(1, m + 1):
            loop = m - t + 1
            meet = -(-t // loop) * loop  # the first whole number of rounds that is at least t
            total += differ / N * (2 + 3 * (meet - 1) + 2 * t)
    return total


for N in (256, 4096, 16**4):
    print(f"N = {N:,}: {average_hashes(N) / sqrt(N):.4f} sqrt N hashes on average, exactly")
share = average_hashes(16**4) / 16**2
print(f"for 12 digits that makes {share * 4**12 / 1e6:.0f} million")

# The same by running it. Starts that share one map fall into the same few loops,
# so each run gets a map of its own: every file begins with the number of the run.
runs = [walk("start!", 4, f"{i}:")["hashes"] / 4**4 for i in range(20000)]
print(f"four digits, 20,000 maps: {mean(runs):.2f} +- {stdev(runs) / sqrt(len(runs)):.2f} sqrt N")

big = walk("birthday-problem", 12)
print("twelve digits from 'birthday-problem':", big)

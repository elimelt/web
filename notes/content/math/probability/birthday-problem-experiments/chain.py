"""The chain that collide.py walks: a small one for the drawing, and what the walk costs.

python3 chain.py > chain.txt      (about two minutes; also writes chain.json, which the figure's test reads)
"""
import json
from hashlib import sha1
from math import sqrt

calls = 0


def name(text, digits):
    global calls
    calls += 1
    return sha1(b"blob %d\0%s" % (len(text), text.encode())).hexdigest()[:digits]


def walk(start, digits):
    """The program collide.py, with its steps counted."""
    global calls
    calls = 0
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
while (x := name(chain[-1], 2)) not in chain:
    chain.append(x)
entrance = chain.index(x)
small = walk("notes", 2)
assert small["files"] == (chain[entrance - 1], chain[-1]) and small["name"] == x == chain[entrance]
assert small["met"] == chain[small["first"]] and small["second"] == entrance
print("two digits from 'notes':", " ".join(chain), "and then", x, "again")
print(small)
with open("chain.json", "w") as f:
    json.dump({"chain": chain, "entrance": entrance, "met": small["met"]}, f)

runs = [walk(f"seed-{i}!", 5)["hashes"] for i in range(1500)]
mean = sum(runs) / len(runs)
print(f"five digits, 1,500 starts: {mean:,.0f} hashes on average, {mean / 4**5:.2f} sqrt N; for 12 digits that makes {mean / 4**5 * 4**12 / 1e6:.0f} million")

big = walk("birthday-problem", 12)
print("twelve digits from 'birthday-problem':", big)

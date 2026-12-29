"""Which row lengths make a column overflow its L1 sets.

  python3 row_rule.py        checks the rule against out/row_sweep.txt
"""
from math import gcd

SETS, WAYS = 64, 12

def room(row):
    """Places a column can use. row: row length in blocks."""
    sets = SETS // gcd(row, SETS)
    return sets * WAYS

def slow(n):
    """n x n doubles, n a multiple of 8, 8 doubles to a block."""
    return n > room(n // 8)

if __name__ == "__main__":
    right = wrong = 0
    for line in open("out/row_sweep.txt"):
        n, _, misses, *_ = line.split()
        n, misses = int(n), float(misses)
        if n % 8:
            continue
        # 0.25 misses per element is the least possible, 1.125 the most.
        if slow(n) == (misses > 1) and (slow(n) or misses < 0.27):
            right += 1
        else:
            wrong += 1
            print(f"n = {n}: room for {room(n // 8)}, {misses} misses per element")
    print(f"{right} sizes as the rule says, {wrong} not")
    print("slow up to 512:", [n for n in range(64, 513, 8) if slow(n)])

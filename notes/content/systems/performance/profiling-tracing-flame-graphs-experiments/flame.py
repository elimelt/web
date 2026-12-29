"""Reads folded stacks: box widths and own time.

    python flame.py out.folded     # functions by own time
"""
import sys
from collections import Counter


def box_widths(lines):
    width = Counter()
    for line in lines:
        stack, n = line.rsplit(" ", 1)
        calls = tuple(stack.split(";"))
        for i in range(len(calls)):
            width[calls[:i + 1]] += int(n)
    return width


def own_time(lines):
    own = Counter()
    for line in lines:
        stack, n = line.rsplit(" ", 1)
        own[stack.split(";")[-1]] += int(n)
    return own


if __name__ == "__main__":
    lines = open(sys.argv[1]).read().splitlines()
    own = own_time(lines)
    total = sum(own.values())
    print(f"{total} samples")
    for name, n in own.most_common(15):
        print(f"{n / total:6.1%}  {name}")

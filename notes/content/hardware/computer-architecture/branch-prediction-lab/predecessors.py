"""Which branches run just before gzip's literal-or-match test, and how they went.

usage: python3 predecessors.py gzip.bin
gzip.bin is a btrace trace; the branch is the one piles.py sorts (offset 0x51b5).
Prints the last two outcomes before each run, by branch, then checks whether the
address of the last branch alone tells literals from matches.
"""
import collections, struct, sys
raw = open(sys.argv[1], 'rb').read()
T = [(x >> 2, x & 1) for x in struct.unpack(f'<{len(raw)//8}Q', raw)]
seen = {p for p, _ in T}
base = next(p - 0x51b5 for p in seen if p & 0xfff == 0x1b5 and p + 0x21 in seen)
paths, by_last = collections.Counter(), collections.defaultdict(set)
for i, (p, t) in enumerate(T):
    if p == base + 0x51b5:
        (a, at), (b, bt) = T[i - 2], T[i - 1]
        paths[f"{a - base:#x} {'NT'[at]}, {b - base:#x} {'NT'[bt]}", ('literal', 'match')[t]] += 1
        by_last[b].add(t)
for (path, what), n in paths.most_common():
    print(f'{n:>6} {what:<8}{path}')
print('last address settles it:', all(len(s) == 1 for s in by_last.values()))

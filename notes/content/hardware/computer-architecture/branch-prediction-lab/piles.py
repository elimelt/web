"""Sort every execution of one gzip branch by the outcomes of the h branches before it.

usage: python3 piles.py gzip.bin > gzip-literal-or-match.json
gzip.bin is a btrace trace. The branch is gzip 1.12's `if (dist == 0)` in ct_tally()
(offset 0x51b5 in Ubuntu's 1.12-1ubuntu3.2 binary; taken = a match, not taken = a literal).
piles[h][history] = [not taken, taken]; history is oldest outcome first.
counter[h] = misses of one 2-bit counter per pile, trained in order from weakly not taken.
"""
import collections, json, struct, sys
raw = open(sys.argv[1], 'rb').read()
T = [(x >> 2, x & 1) for x in struct.unpack(f'<{len(raw)//8}Q', raw)]
seen = {p for p, _ in T}
base = next(p - 0x51b5 for p in seen if p & 0xfff == 0x1b5 and p + 0x21 in seen)
X = base + 0x51b5
out = {'runs': sum(p == X for p, _ in T), 'piles': [], 'best_guess_misses': [], 'counter_misses': []}
for h in range(13):
    piles = collections.defaultdict(lambda: [0, 0]); table = {}; g = miss = 0
    for p, t in T:
        if p == X:
            piles[format(g, f'0{h}b') if h else ''][t] += 1
            s = table.get(g, 1); miss += (s >= 2) != t
            table[g] = min(3, s + 1) if t else max(0, s - 1)
        g = ((g << 1) | t) & ((1 << h) - 1)
    out['piles'].append(piles)
    out['best_guess_misses'].append(sum(min(v) for v in piles.values()))
    out['counter_misses'].append(miss)
json.dump(out, sys.stdout, separators=(',', ':'))

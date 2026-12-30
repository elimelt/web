"""Greedy BPE against the best possible merges, by trying every sequence.

    python3 merge_game.py > <figure folder>/cases.json       # a second
    python3 merge_game.py <nltk gutenberg folder> > results/merge_game.json

Checks the page's merge game (its tests read the "cases" below) and asks how
often greedy loses on three random words. Ties go to the first pair counted;
the random draws also try every other way of breaking them.
"""
import glob, json, random, re, sys
from bpe import apply_bpe, learn_bpe

def count(ws):
    c = {}
    for w in ws:
        for p in zip(w, w[1:]): c[p] = c.get(p, 0) + 1
    return c

def join(ws, p):
    out = []
    for w in ws:
        r, i = [], 0
        while i < len(w):
            if w[i:i + 2] == p: r.append(p[0] + p[1]); i += 2
            else: r.append(w[i]); i += 1
        out.append(tuple(r))
    return tuple(out)

size = lambda ws: sum(map(len, ws))
start = lambda words: tuple(tuple(w) for w in words)

def best(words, k):
    layer = {start(words)}
    for _ in range(k):
        layer = {join(w, p) for w in layer for p in count(w)} or layer
    return min(map(size, layer))

def greedy(words, k):  # the printed code, word by word
    m = learn_bpe(words, k)
    return sum(len(apply_bpe(w, m)) for w in words), ["".join(p) for p in m]

def tie_sizes(words, k):  # greedy under every way of breaking ties
    layer = {start(words)}
    for _ in range(k):
        nxt = set()
        for w in layer:
            c = count(w)
            if c: nxt |= {join(w, p) for p in c if c[p] == max(c.values())}
            else: nxt.add(w)
        layer = nxt
    return sorted({size(w) for w in layer})

if __name__ == "__main__":
    CASES = ["resides pansies relaxes", "low lowest newer", "aab aab ab", "banana bandana cabana",
             "she sells seashells", "a bb ccc", "mississippi", "intention execution"]
    out = {"cases": []}
    for c in CASES:
        w = c.split(); n, m = greedy(w, 3)
        out["cases"].append({"words": c, "start": sum(map(len, w)), "greedy": n, "merges": m,
                             "ties": tie_sizes(w, 3), "best": best(w, 3)})
    w = start("resides pansies relaxes".split())
    for order in (["re", "si", "es"], ["es", "re", "si"]):
        x = w
        for p in order: x = join(x, tuple(p))
        out["+".join(order)] = [size(x), [" ".join(y) for y in x]]
    if len(sys.argv) < 2: sys.exit(print(json.dumps(out)))
    text = " ".join(open(p, encoding="latin-1").read() for p in sorted(glob.glob(sys.argv[1] + "/*.txt")))
    vocab = sorted({w for w in re.findall(r"\b[a-z]{5,8}\b", text)})
    rng = random.Random(1); N = 1000; gap = {}
    some = every = 0; worst = []
    for _ in range(N):
        ws = rng.sample(vocab, 3); b = best(ws, 3); d = greedy(ws, 3)[0] - b
        ties = tie_sizes(ws, 3); some += ties[-1] > b; every += ties[0] > b
        gap[d] = gap.get(d, 0) + 1
        if d: worst.append(" ".join(ws))
    out["random"] = {"groups": N, "vocabulary": len(vocab), "symbols over the best": dict(sorted(gap.items())),
                     "some way of breaking ties loses": some, "every way loses": every, "examples": worst[:20]}
    print(json.dumps(out, indent=1))

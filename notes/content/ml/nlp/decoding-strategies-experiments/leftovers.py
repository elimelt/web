"""What is still wrong at width 100, and how much of the lost BLEU it explains.

    python3 leftovers.py > leftovers.json

copied: at least half of the output's runs of four tokens stand in the English
source. looped: a run of four tokens occurs three times or more. short: less
than half the reference's length. "without" puts the same rule's output at the
narrower width in place of those outputs and scores again.
"""
import gzip, json, sys
from collections import Counter
from bleu import bleu, stats, tokens

lines_of = lambda f: open(f, encoding="utf-8").read().split("\n")
src = [tokens(l) for l in lines_of("data/newstest2021.en-de.src.en")]
ref = [tokens(l) for l in lines_of("data/newstest2021.en-de.ref.A.de")]
by = {}
for l in gzip.open("results.jsonl.gz", "rt", encoding="utf-8"):
    r = json.loads(l)
    by.setdefault(r["line"], {})[r["k"]] = r
runs = lambda t: [tuple(t[i:i + 4]) for i in range(len(t) - 3)]
hyp = {(l, k, rule): tokens(by[l][k][rule]["text"]) for l in by for k in by[l] for rule in ("raw", "norm")}


def copied(l, h):
    s = set(runs(src[l]))
    return bool(runs(h)) and sum(r in s for r in runs(h)) >= 0.5 * len(runs(h))


looped = lambda l, h: bool(runs(h)) and max(Counter(runs(h)).values()) >= 3
short = lambda l, h: len(h) < 0.5 * len(ref[l])


def main():
    corpus = lambda pick: round(bleu([sum(x) for x in zip(*(stats(pick(l), ref[l]) for l in by))]), 2)
    out = {}
    for rule, narrow in (("raw", 2), ("norm", 5)):
        for k in (1, 2, 3, 5, 10, 20, 50, 100):
            out[f"{rule}@{k}"] = {f.__name__ if n is None else n: [l for l in by if f(l, hyp[l, k, rule])]
                                  for n, f in (("copied", copied), ("looped", looped), ("short", short))}
        bad = out[f"{rule}@100"]
        out[f"{rule}: BLEU"] = {
            "narrow": corpus(lambda l: hyp[l, narrow, rule]), "100": corpus(lambda l: hyp[l, 100, rule]),
            **{f"without {n}": corpus(lambda l: hyp[l, narrow if l in bad[n] else 100, rule]) for n in bad},
            "without any": corpus(lambda l: hyp[l, narrow if any(l in b for b in bad.values()) else 100, rule])}
    json.dump(out, sys.stdout, indent=None)


if __name__ == "__main__":
    main()

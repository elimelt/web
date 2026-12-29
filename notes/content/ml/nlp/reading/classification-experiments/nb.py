from collections import Counter
from math import log


def train(reviews, alpha=1):
    seen = {"+": Counter(), "-": Counter()}
    docs = Counter()
    for words, label in reviews:
        seen[label].update(words)
        docs[label] += 1
    known = seen["+"].keys() | seen["-"].keys()

    def rate(label):
        total = seen[label].total() + alpha * len(known)
        return {w: (seen[label][w] + alpha) / total
                for w in known}

    good, bad = rate("+"), rate("-")
    weight = {w: log(good[w] / bad[w]) for w in known}
    prior = log(docs["+"] / docs["-"])
    return prior, weight


def score(words, prior, weight):
    return prior + sum(weight.get(w, 0) for w in words)

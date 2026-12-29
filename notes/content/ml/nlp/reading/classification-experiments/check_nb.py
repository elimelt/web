"""Checks nb.py: the book's worked example, and scikit-learn on 2,000 reviews.

Usage: python check_nb.py DATA_DIR
"""
import sys
from math import exp, log

import numpy as np
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.naive_bayes import MultinomialNB

import nb
from nb_bench import TOKEN, load, tokenize

BOOK = [("just plain boring", "-"), ("entirely predictable and lacks energy", "-"),
        ("no surprises and very few laughs", "-"), ("very powerful", "+"),
        ("the most fun film of the summer", "+")]
prior, weight = nb.train([(t.split(), c) for t, c in BOOK])
s = nb.score("predictable with no fun".split(), prior, weight)
good, bad = 2 / 5 * 1 * 1 * 2 / 29**3, 3 / 5 * 2 * 2 * 1 / 34**3
print(f"book: {bad:.3g} against {good:.3g}, log ratio {s:.4f}, positive {1 / (1 + exp(-s)):.3f}")
assert len(weight) == 20 and abs(s - log(good / bad)) < 1e-12

docs, y, _ = load(sys.argv[1])
prior, weight = nb.train([(tokenize(d), "+" if c else "-") for d, c in zip(docs, y)])
v = CountVectorizer(token_pattern=TOKEN)
m = MultinomialNB(alpha=1).fit(v.fit_transform(docs), y)
llr = m.feature_log_prob_[1] - m.feature_log_prob_[0]
gap = max(abs(weight[w] - llr[i]) for w, i in v.vocabulary_.items())
print(f"reviews: {len(weight):,} weights, largest difference from scikit-learn {gap:.1g}")
assert gap < 1e-9 and prior == 0

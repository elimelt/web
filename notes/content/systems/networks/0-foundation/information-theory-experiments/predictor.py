"""A player of Shannon's guessing game that has only counted letters.

It read 5 million letters of old books and counted what followed every run of
up to ORDER letters. predict() turns the counts into a probability for each of
the 27 symbols (a to z and the space).
"""

import re
from collections import Counter, defaultdict

LETTERS = " abcdefghijklmnopqrstuvwxyz"
ORDER = 5


def plain(text):
    """Lower case, letters only, one space between words."""
    return " ".join(re.sub("[^a-z]+", " ", text.lower()).split())


def count(book, wanted):
    """What followed each of the wanted runs of letters."""
    after = defaultdict(Counter)
    for k in range(ORDER + 1):
        for i in range(k, len(book)):
            run = book[i - k : i]
            if run in wanted:
                after[run][book[i]] += 1
    return after


def predict(before, after):
    p = {x: 1 / 27 for x in LETTERS}
    for k in range(min(ORDER, len(before)) + 1):
        seen = after[before[len(before) - k:]]
        n, kinds = sum(seen.values()), len(seen)
        if n == 0:
            break
        # Trust the longer run as far as it is known.
        p = {x: (seen[x] + kinds * p[x]) / (n + kinds)
             for x in LETTERS}
    return p


def play(text, after):
    """Guesses needed and probability given, per letter."""
    for i, letter in enumerate(text):
        p = predict(text[:i], after)
        order = sorted(LETTERS, key=lambda x: -p[x])
        yield order.index(letter) + 1, p[letter]


def runs(text):
    return {text[i - k : i] for i in range(len(text)) for k in range(min(i, ORDER) + 1)}

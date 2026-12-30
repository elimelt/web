"""Byte-pair encoding, as printed in the note."""
import re
from collections import Counter


def merge(word, a, b):
    # only where both are whole symbols
    pair = re.escape(f"{a} {b}")
    find = rf"(?<!\S){pair}(?!\S)"
    return re.sub(find, lambda m: a + b, word)


def learn_bpe(words, k):
    vocab = Counter(" ".join(w) for w in words)
    merges = []
    for _ in range(k):
        pairs = Counter()
        for word, n in vocab.items():
            s = word.split()
            for pair in zip(s, s[1:]):
                pairs[pair] += n
        if not pairs:
            break
        best = max(pairs, key=pairs.get)
        merges.append(best)
        vocab = {merge(w, *best): n
                 for w, n in vocab.items()}
    return merges


def apply_bpe(word, merges):
    word = " ".join(word)
    for a, b in merges:
        word = merge(word, a, b)
    return word.split()

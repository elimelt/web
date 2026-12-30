"""Checks choose.py in two ways, with no model to download.

1. On small random models over a vocabulary where every word has one spelling,
   against a sum over every string the model can write.
2. On T5's recorded next-token probabilities (figure.json), against the exact
   distribution that distortion.py summed over all spellings of each word.

From notes/: python3 content/ml/serving-systems/structured-output/test_choose.py
"""

import json
from itertools import product
from pathlib import Path

import numpy as np

from choose import choose

HERE = Path(__file__).resolve().parent


def random_model(rng, size):
    """Next-token probabilities that depend on the last two tokens."""
    table = rng.dirichlet(np.full(size, 0.4), size=(size + 1, size + 1))

    def next_probs(tokens):
        a, b = ([-1, -1] + list(tokens))[-2:]
        return table[a, b]

    return next_probs


def test_random(trials=200):
    vocab = ["a", "b", "c", " ", "."]
    ends = [3, 4]
    words = ["a", "ab", "abc", "ba", "bcc", "c"]
    encode = lambda w: [vocab.index(ch) for ch in w]
    rng = np.random.default_rng(1)
    for _ in range(trials):
        model = random_model(rng, len(vocab))
        prompt = list(rng.integers(0, 5, 3))
        # Every string of four tokens, filed under the word it begins with.
        brute = dict.fromkeys(words, 0.0)
        for s in product(range(5), repeat=4):
            p, seen = 1.0, list(prompt)
            for t in s:
                p *= model(seen)[t]
                seen.append(t)
            text = "".join(vocab[t] for t in s)
            cut = next((i for i, ch in enumerate(text) if ch in " ."), None)
            if cut is not None and text[:cut] in brute:
                brute[text[:cut]] += p
        total = sum(brute.values())
        got = choose(model, prompt, words, encode, ends)
        assert all(abs(got[w] - brute[w] / total) < 1e-12 for w in words)


def recorded(fig, k):
    """T5 at one of the recorded places, as a next_probs function over tree nodes."""
    rows, n, words = fig["prompts"][k]["rows"], len(fig["parent"]), fig["words"]
    calls = []

    def next_probs(tokens):
        node = tokens[-1] if tokens else 0
        calls.append(node)
        probs = np.zeros(n + 1)
        for child, p in rows[node]["cont"]:
            probs[child] = p
        # All tokens that end the node's own word, as one entry.
        probs[n] = sum(p for w, p in rows[node]["term"].items()
                       if fig["text"][node] == " " + words[int(w)])
        return probs

    spelling = {}
    for i, r in enumerate(rows):
        for w in r["canon"]:
            path, j = [], i
            while j > 0:
                path.insert(0, j)
                j = fig["parent"][j]
            spelling[words[int(w)]] = path
    return next_probs, spelling.__getitem__, [n], calls


def test_recorded():
    fig = json.loads((HERE / "figure.json").read_text())
    for k, place in enumerate(fig["prompts"]):
        model, encode, ends, calls = recorded(fig, k)
        got = choose(model, [], fig["words"], encode, ends)
        exact = dict(zip(fig["words"], place["exact"]))
        off = 0.5 * sum(abs(got[w] - exact[w]) for w in got)
        assert off < 0.02 and len(calls) == len(set(calls)) == 26, (off, len(calls))
        top = sorted(got, key=got.get, reverse=True)[:3]
        print(f"...{place['ctx'][-30:]!r}, off by {off:.4f}:", {w: round(got[w], 4) for w in top})


if __name__ == "__main__":
    test_random()
    test_recorded()
    print("ok")

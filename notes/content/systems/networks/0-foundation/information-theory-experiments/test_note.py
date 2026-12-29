"""Checks the code printed in the note and the numbers its text gives.

    python3 test_note.py
"""

import json
import math
import random
import sys
from itertools import product
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import predictor
from huffman import huffman
from huffman_reference import lengths_for

record = json.loads((HERE / "guessing.json").read_text())


def cost(message):
    code = huffman(message)
    return sum(len(code[s]) for s in message)


def best_cost(counts):
    """Brute force: the cheapest codeword lengths that fit Kraft's inequality."""
    m = len(counts)
    return min(
        sum(c * l for c, l in zip(counts, ls))
        for ls in product(range(1, m + 1), repeat=m)
        if sum(2.0**-l for l in ls) <= 1
    )


def test_huffman():
    rng = random.Random(1952)
    for _ in range(40):
        counts = [rng.randint(1, 30) for _ in range(rng.randint(2, 6))]
        message = [s for s, c in enumerate(counts) for _ in range(c)]
        assert cost(message) == best_cost(counts)
        ref = lengths_for(dict(enumerate(counts)))
        assert cost(message) == sum(counts[s] * l for s, l in ref.items())
        words = sorted(huffman(message).values())
        assert not any(b.startswith(a) for a, b in zip(words, words[1:]))


def test_the_notes_totals():
    letters = "".join(s["given"] + s["hidden"] for s in record["sentences"])
    guesses = [g for s in record["sentences"] for g in s["guesses"]]
    assert len(letters) == len(guesses) == 309
    assert (cost(letters), cost(guesses)) == (1221, 662)
    assert sum(g == 1 for g in guesses) == 197
    surprise = sum(sum(s["bits"]) for s in record["sentences"])
    assert round(surprise) == 523
    assert sum(s["sent_bits"] for s in record["sentences"]) == 528
    entropy = lambda m: sum(-math.log2(m.count(x) / len(m)) for x in m) / len(m)
    assert (round(entropy(letters), 1), round(entropy(guesses), 1)) == (3.9, 2.1)
    assert record["held_out"]["player_without_same_author"] == 2.027


def test_predictions_are_probabilities():
    book = predictor.plain("the cat sat on the mat and the dog sat on the cat")
    after = predictor.count(book, predictor.runs("the cat sat on that"))
    for i in range(12):
        p = predictor.predict("the cat sat on that"[:i], after)
        assert math.isclose(sum(p.values()), 1) and min(p.values()) > 0
    # By hand: after "" nothing but the letter shares; 49 letters, 13 kinds.
    n, t = len(book), book.count("t")
    kinds = len(set(book))
    assert math.isclose(predictor.predict("", after)["t"], (t + kinds / 27) / (n + kinds))


def test_channel():
    h = lambda p: -p * math.log2(p) - (1 - p) * math.log2(1 - p)
    assert round(1000 * (1 - h(0.01))) == 919
    c = lambda b, snr: b * math.log2(1 + snr)
    assert round(c(3000, 1000), -2) == 29900
    assert round(c(3000, 2000), -2) == 32900
    assert round(c(6000, 500), -2) == 53800
    assert round(3e6 * math.log2(math.e), -5) == 4300000
    assert round(10 * math.log10(2 ** (33600 / 3429) - 1), 1) == 29.5
    assert round(c(3000, 1000) / 1.3, -3) == 23000


if __name__ == "__main__":
    for name, test in list(globals().items()):
        if name.startswith("test_"):
            test()
            print("ok", name)

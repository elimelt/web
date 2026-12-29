"""Plays the guessing game with predictor.py and checks what the note says about it.

    python3 -I guessing.py BOOKS_DIR > guessing.json

BOOKS_DIR holds the text files of NLTK's Gutenberg selection:
https://raw.githubusercontent.com/nltk/nltk_data/gh-pages/packages/corpora/gutenberg.zip
All the books used were published before 1929. The four sentences in
sentences.json were written for the note, so no book contains them.
"""

import bz2
import json
import lzma
import math
import subprocess
import sys
from collections import Counter
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import predictor as P

READ = """austen-emma austen-persuasion austen-sense bryant-stories
burgess-busterbrown carroll-alice chesterton-ball chesterton-brown
edgeworth-parents melville-moby_dick""".split()
HELD_OUT = "chesterton-thursday"


def exact(before, after):
    """The player's probabilities as intervals of [0, 1), in a fixed order."""
    p = {x: Fraction(v) for x, v in P.predict(before, after).items()}
    total, low, out = sum(p.values()), Fraction(0), {}
    for x in P.LETTERS:
        out[x] = (low / total, p[x] / total)
        low += p[x]
    return out


def send(text, after):
    """Arithmetic coding: the fewest bits that name a point inside the text's interval."""
    low, width = Fraction(0), Fraction(1)
    for i, x in enumerate(text):
        a, w = exact(text[:i], after)[x]
        low, width = low + width * a, width * w
    n = 0
    while True:
        k = math.ceil(low * 2**n)
        # Every continuation of the n bits has to stay inside the interval.
        if Fraction(k + 1, 2**n) <= low + width:
            return format(k, f"0{n}b") if n else ""
        n += 1


def receive(bits, length, after):
    """The twin: it makes the same predictions and reads the letters back."""
    point, text = Fraction(int(bits, 2), 2 ** len(bits)), ""
    while len(text) < length:
        for x, (a, w) in exact(text, after).items():
            if a <= point < a + w:
                text, point = text + x, (point - a) / w
                break
    return text


def gzip(raw):
    return subprocess.run(["gzip", "-9", "-n", "-c"], input=raw, stdout=subprocess.PIPE, check=True).stdout


def order0(text):
    n = len(text)
    return sum(c / n * math.log2(n / c) for c in Counter(text).values())


def strangers(read, held):
    """Bits a letter on the held-out book for a player that read no other book by its author."""
    others = " ".join(read(n) for n in READ if not n.startswith(HELD_OUT.split("-")[0]))
    after = P.count(others, P.runs(held))
    return sum(-math.log2(p) for _, p in P.play(held, after)) / len(held)


def main(books):
    read = lambda n: P.plain((books / f"{n}.txt").read_text(encoding="latin-1"))
    book, held = " ".join(map(read, READ)), read(HELD_OUT)
    sentences = json.loads((HERE / "sentences.json").read_text())
    texts = [s["given"] + s["hidden"] for s in sentences]
    assert not any(t in book for t in texts)
    after = P.count(book, set().union(*map(P.runs, [held, *texts])))

    out = {"order": P.ORDER, "letters_read": len(book), "sentences": []}
    for s, t in zip(sentences, texts):
        plays = list(P.play(t, after))
        bits = send(t, after)
        assert receive(bits, len(t), after) == t
        out["sentences"].append({
            **s,
            "guesses": [g for g, _ in plays],
            "bits": [round(-math.log2(p), 3) for _, p in plays],
            "sent_bits": len(bits),
            "gzip_bytes": len(gzip(t.encode())),
        })
    raw = held.encode()
    size = lambda b: round(8 * len(b) / len(raw), 3)
    plays = list(P.play(held, after))
    out["held_out"] = {
        "book": HELD_OUT, "letters": len(held),
        "letter_frequencies": round(order0(held), 3),
        "gzip": size(gzip(raw)),
        "bzip2": size(bz2.compress(raw, 9)),
        "xz": size(lzma.compress(raw, preset=9)),
        "player": round(sum(-math.log2(p) for _, p in plays) / len(held), 3),
        "player_without_same_author": round(strangers(read, held), 3),
        "first_guess_right": round(sum(g == 1 for g, _ in plays) / len(held), 3),
        "guess_counts": [Counter(g for g, _ in plays)[i] for i in range(1, 28)],
    }
    json.dump(out, sys.stdout, indent=1)
    print()


if __name__ == "__main__":
    main(Path(sys.argv[1]))

"""The page's puzzle, by brute force over all 256 settings.

Cells are the letters a b g n o r t u. A word's three letters are its cells, and its
bit is bit 24 of its 32-bit FNV-1a hash. (Bit 0 won't do: it is the xor of the letters'
own lowest bits, so a filter that stores those passes every word there is.)
"""
import itertools
import math

L = "abgnortu"
W = ["bag", "gun", "oat", "rug", "rut", "ban"]
STRANGERS = "art bar bat bug bun but got gut nor not nut oar our rag ran rob rot rub run tan".split()


def fnv(s):
    h = 0x811C9DC5
    for c in s:
        h = ((h ^ ord(c)) * 0x01000193) & 0xFFFFFFFF
    return h


def fmix(h):
    h = ((h ^ h >> 16) * 0x85EBCA6B) & 0xFFFFFFFF
    h = ((h ^ h >> 13) * 0xC2B2AE35) & 0xFFFFFFFF
    return h ^ h >> 16


def bit(w, row=0):
    return fmix(fnv(w)) >> row - 1 & 1 if row else fnv(w) >> 24 & 1


def right(w, ones, row=0):
    return sum(c in ones for c in w) % 2 == bit(w, row)


def settings(words, row=0):
    every = ("".join(c for c, x in zip(L, v) if x) for v in itertools.product((0, 1), repeat=8))
    return [s for s in every if all(right(w, s, row) for w in words)]


def stuck(words):
    """Cross out words that have a letter of their own; return the rest."""
    left = list(words)
    while True:
        own = [w for w in left if any(sum(c in x for x in left) == 1 for c in w)]
        if not own:
            return left
        left.remove(own[0])


def main():
    print("bits", {w: bit(w) for w in W + ["not", "oar"]})
    for extra in ([], ["not"], ["oar"]):
        print("with", extra, "settings that work", settings(W + extra), "stuck", stuck(W + extra))

    for r in range(1, 7):
        for some in itertools.combinations(W, r):
            odd = [c for c in L if sum(c in w for w in some) % 2]
            if odd == sorted("oar"):
                print("oar is the sum of", some, "whose bits add up to", sum(map(bit, some)) % 2)

    # Further rows of cells, each solved for another bit; letters nobody settles (b, n) stay 0.
    rest = [next(s for s in settings(W, row) if not set("bn") & set(s)) for row in (1, 2, 3)]
    for first in settings(W):
        left, out = STRANGERS, []
        for row, ones in enumerate([first] + rest):
            left = [w for w in left if right(w, ones, row)]
            out.append(left)
        print("letters set", first, "strangers that pass", [len(x) for x in out], out)

    # A quotient filter of eight slots for the same words: 3 bits of the hash name the slot, 4 are stored.
    at = 0
    for h, w in sorted((fnv(w) >> 25, w) for w in W):
        at = max(at, h >> 4)
        print(f"quotient {w} home {h >> 4:03b} rest {h & 15:04b} slot {at}")
        at += 1

    # Three random cells per key, many keys: cells per key needed.
    peel = min(x / (3 * (1 - math.exp(-x)) ** 2) for x in (i / 1e5 for i in range(1000, 500000)))
    lo, hi = 1.3, 5
    for _ in range(100):
        x = (lo + hi) / 2
        low = x * (math.exp(x) - 1) / (math.exp(x) - 1 - x) < 3
        lo, hi = (x, hi) if low else (lo, x)
    solve = lo / (3 * (1 - math.exp(-lo)) ** 2)
    print(f"cells per key: crossing out needs {1 / peel:.4f}, a solution {1 / solve:.4f}")


if __name__ == "__main__":
    main()

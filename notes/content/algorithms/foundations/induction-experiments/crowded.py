"""The pigeonhole proofs of the induction note, as programs."""


def crowded(bins):
    """bins: n counts that add up to n + 1."""
    first, rest = bins[0], bins[1:]
    if first >= 2:
        return 0
    if first == 0:
        i = next(i for i, b in enumerate(rest) if b)
        rest[i] -= 1
    return 1 + crowded(rest)


def crowded_wide(bins):
    """bins: n counts that add up to more than n."""
    if bins[0] >= 2:
        return 0
    return 1 + crowded_wide(bins[1:])

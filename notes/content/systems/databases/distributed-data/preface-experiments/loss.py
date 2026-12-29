from math import comb

def spread(machines, off, pieces):
    """Each piece on any three machines."""
    p = comb(off, 3) / comb(machines, 3)
    return 1 - (1 - p) ** pieces

def grouped(machines, off):
    """Fixed groups of three machines."""
    g = machines // 3
    # Ways to pick the dead so that each group
    # keeps a machine: t groups lose two of three,
    # off - 2t lose one. Either has 3 choices.
    safe = sum(
        comb(g, t) * comb(g - t, off - 2 * t)
        * 3 ** (off - t)
        for t in range(min(g, off // 2) + 1)
    )
    return 1 - safe / comb(3 * g, off)

print(f"{spread(3000, 30, 10_000_000):.2%}")
print(f"{grouped(3000, 30):.2%}")

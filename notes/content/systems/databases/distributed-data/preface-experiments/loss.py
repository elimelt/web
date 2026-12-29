from math import comb

def spread(machines, off, pieces):
    """Each piece on any three machines."""
    p = comb(off, 3) / comb(machines, 3)
    return 1 - (1 - p) ** pieces

def grouped(machines, off):
    """Machines in fixed groups of three."""
    g = machines // 3
    # ways to pick the dead that leave no group empty:
    # t groups lose two machines, off - 2t lose one
    safe = sum(
        comb(g, t) * comb(g - t, off - 2 * t)
        * 3 ** (off - t)
        for t in range(min(g, off // 2) + 1)
    )
    return 1 - safe / comb(3 * g, off)

print(f"{spread(3000, 30, 10_000_000):.2%}")
print(f"{grouped(3000, 30):.2%}")

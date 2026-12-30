from math import comb

def any_lost(machines, off, groups):
    """Chance that a whole group is off."""
    # Threes all off, among all threes
    one = comb(off, 3) / comb(machines, 3)
    # Groups count as independent draws
    return 1 - (1 - one) ** groups

for n in 10**7, 1_500_000, 5_000, 1_000:
    p = any_lost(3000, 30, n)
    print(f"{n:,} {p:.2%}")

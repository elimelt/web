def watch(sales, limit=20):
    """Bet on every sale. Stop when 1 has grown to limit."""
    a = b = 0
    wealth = 1.0
    for version in sales:
        share_a = (a + 1) / (a + b + 2)
        if version == "A":
            wealth *= 2 * share_a
            a += 1
        else:
            wealth *= 2 * (1 - share_a)
            b += 1
        if wealth >= limit:
            break
    return wealth, a, b

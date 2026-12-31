def watch(sales, limit=20):
    """Bet on every sale until the wealth reaches limit."""
    a = b = 0
    wealth = 1.0
    for page in sales:
        share_a = (a + 1) / (a + b + 2)
        if page == "A":
            wealth *= 2 * share_a
            a += 1
        else:
            wealth *= 2 * (1 - share_a)
            b += 1
        if wealth >= limit:
            break
    return wealth, a, b

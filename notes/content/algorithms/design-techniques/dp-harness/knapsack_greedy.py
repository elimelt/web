def half_the_best(weights, values, W):
    """Weights are above 0, at most W / 2."""
    def density(i):
        return values[i] / weights[i]

    w = v = 0
    items = range(len(weights))
    for i in sorted(items, key=density,
                    reverse=True):
        if w + weights[i] > W:
            break
        w += weights[i]
        v += values[i]
    return v

def half_the_best(weights, values, W):
    """Needs every weight to be at most W / 2."""
    order = sorted(range(len(weights)), reverse=True,
                   key=lambda i: values[i] / weights[i])
    w = v = 0
    for i in order:
        if w + weights[i] > W:
            break
        w += weights[i]
        v += values[i]
    return v

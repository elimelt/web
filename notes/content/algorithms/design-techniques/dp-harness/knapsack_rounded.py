def knapsack_rounded(W, w, v, eps):
    """A value of at least (1 - eps) times the best."""
    items = [i for i in range(len(w))
             if w[i] <= W and v[i] > 0]
    if not items:
        return 0
    unit = eps * max(v[i] for i in items) / len(items)
    # rounded total -> (weight, true value),
    # keeping only the lightest for each total
    lightest = {0: (0, 0)}
    for i in items:
        for t, (weight, value) in list(lightest.items()):
            t += int(v[i] / unit)
            new = (weight + w[i], value + v[i])
            if new[0] <= min(W, lightest.get(t, (W,))[0]):
                lightest[t] = new
    return max(value for _, value in lightest.values())

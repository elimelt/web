def knapsack_rounded(W, w, v, eps):
    """At least (1 - eps) of the best."""
    items = [i for i in range(len(w))
             if w[i] <= W and v[i] > 0]
    if not items:
        return 0
    top = max(v[i] for i in items)
    unit = eps * top / len(items)
    # rounded total -> weight, true value
    # of the lightest way to reach it
    lightest = {0: (0, 0)}
    for i in items:
        found = list(lightest.items())
        for t, (wt, val) in found:
            t += int(v[i] / unit)
            wt, val = wt + w[i], val + v[i]
            most, _ = lightest.get(t, (W, 0))
            if wt <= most:
                lightest[t] = (wt, val)
    return max(val for _, val
               in lightest.values())

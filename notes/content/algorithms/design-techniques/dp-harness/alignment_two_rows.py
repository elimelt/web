def last_row(x, y, gap=1, mismatch=1):
    """x against each beginning of y."""
    prev = [j * gap
            for j in range(len(y) + 1)]
    for i, a in enumerate(x, 1):
        curr = [i * gap]
        for j, b in enumerate(y, 1):
            same = a == b
            cost = 0 if same else mismatch
            curr.append(min(
                prev[j - 1] + cost,
                prev[j] + gap,
                curr[j - 1] + gap))
        prev = curr
    return prev

def hirschberg(x, y):
    """An alignment, without a table."""
    m, n = len(x), len(y)
    if m == 0 or n == 0:
        return x + "-" * n, "-" * m + y
    if m == 1:
        # x stands above an equal letter,
        # or else above the first
        k = max(y.find(x), 0)
        after = "-" * (n - k - 1)
        return "-" * k + x + after, y
    mid = m // 2
    down = last_row(x[:mid], y)
    up = last_row(x[mid:][::-1], y[::-1])
    up.reverse()
    total = [a + b
             for a, b in zip(down, up)]
    cut = total.index(min(total))
    a, b = hirschberg(x[:mid], y[:cut])
    c, d = hirschberg(x[mid:], y[cut:])
    return a + c, b + d

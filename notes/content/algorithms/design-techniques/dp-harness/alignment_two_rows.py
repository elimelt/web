def align_cost_two_rows(x, y, gap=1, mismatch=1):
    """The last row: x against every beginning of y."""
    prev = [j * gap for j in range(len(y) + 1)]
    for i, a in enumerate(x, 1):
        curr = [i * gap]
        for j, b in enumerate(y, 1):
            curr.append(min(
                prev[j - 1] + (0 if a == b else mismatch),
                prev[j] + gap,
                curr[j - 1] + gap))
        prev = curr
    return prev

def hirschberg(x, y):
    """A cheapest alignment, never holding a table."""
    if not x or not y:
        return x + "-" * len(y), "-" * len(x) + y
    if len(x) == 1:
        # x meets its own letter in y, or else the first
        k = max(y.find(x), 0)
        return "-" * k + x + "-" * (len(y) - k - 1), y
    mid = len(x) // 2
    down = align_cost_two_rows(x[:mid], y)
    up = align_cost_two_rows(x[mid:][::-1], y[::-1])
    total = [a + b for a, b in zip(down, up[::-1])]
    cut = total.index(min(total))
    left = hirschberg(x[:mid], y[:cut])
    right = hirschberg(x[mid:], y[cut:])
    return left[0] + right[0], left[1] + right[1]

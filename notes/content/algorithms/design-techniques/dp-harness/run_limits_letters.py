from functools import cache

def num_strings(n, ka, kb):
    limit = {"A": ka, "B": kb}

    @cache
    def ways(left, last, run):
        """Ways to add `left` letters after a run."""
        if left == 0:
            return 1
        other = "B" if last == "A" else "A"
        total = ways(left - 1, other, 1)
        if run < limit[last]:
            total += ways(left - 1, last, run + 1)
        return total

    return ways(n - 1, "A", 1) + ways(n - 1, "B", 1)

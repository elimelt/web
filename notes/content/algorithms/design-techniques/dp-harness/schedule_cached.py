from functools import cache

@cache
def best(requests):
    """Most money from requests that don't clash."""
    if not requests:
        return 0
    (start, end, price), *rest = requests
    fits = [r for r in rest
            if r[1] <= start or end <= r[0]]
    return max(best(tuple(rest)),
               price + best(tuple(fits)))

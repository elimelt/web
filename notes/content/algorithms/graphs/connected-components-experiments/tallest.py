"""Tallest tree that n vertices allow under each rule, by trying every order of merges.

  python3 tallest.py
"""


def tallest(n, smaller_under_larger):
    """States are multisets of (size, height), one pair per tree."""
    start = ((1, 0),) * n
    seen, todo, best = {start}, [start], 0
    while todo:
        trees = todo.pop()
        best = max(best, max(h for _, h in trees))
        for i, (sa, ha) in enumerate(trees):
            for j, (sb, hb) in enumerate(trees):
                if i == j or (smaller_under_larger and sa > sb):
                    continue
                rest = [t for k, t in enumerate(trees) if k not in (i, j)]
                state = tuple(sorted([*rest, (sa + sb, max(hb, ha + 1))]))
                if state not in seen:
                    seen.add(state)
                    todo.append(state)
    return best


print("n   first under second   smaller under larger")
for n in range(1, 13):
    naive, size = tallest(n, False), tallest(n, True)
    assert naive == n - 1 and size == n.bit_length() - 1
    print(f"{n:<3} {naive:<20} {size}")

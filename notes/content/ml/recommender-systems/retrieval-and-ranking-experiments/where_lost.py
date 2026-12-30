"""Name the stage that lost a book, from what each stage let through."""


def where_lost(book, stages):
    for name, survivors in stages:
        if book not in survivors:
            return name
    return "nowhere"


def slate(books, relevance, alike, size, trade=0.7):
    """Maximal marginal relevance: relevant, and unlike what's chosen."""
    chosen, left = [], list(books)
    while left and len(chosen) < size:
        def value(b):
            twin = max((alike(b, c) for c in chosen), default=0)
            return trade * relevance[b] - (1 - trade) * twin
        best = max(left, key=value)
        chosen.append(best)
        left.remove(best)
    return chosen


if __name__ == "__main__":
    log = [("retrieval", {7, 8, 9}), ("filters", {7, 8}), ("ranking", [8])]
    assert [where_lost(b, log) for b in (3, 9, 7, 8)] == ["retrieval", "filters", "ranking", "nowhere"]
    # the example in the note: B is nearly a copy of A, C is unlike both
    rel = {"A": 0.9, "B": 0.85, "C": 0.6}
    alike = lambda a, b: 0.95 if {a, b} == {"A", "B"} else 0.1
    assert slate("ABC", rel, alike, 2) == ["A", "C"]
    # A is sold out. Filtered after: C alone. Filtered before: B and C.
    assert [b for b in slate("ABC", rel, alike, 2) if b != "A"] == ["C"]
    assert slate("BC", rel, alike, 2) == ["B", "C"]
    b, c = 0.7 * 0.85 - 0.3 * 0.95, 0.7 * 0.6 - 0.3 * 0.1
    print("second place:", round(b, 2), round(c, 2))

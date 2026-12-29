from bisect import bisect_right

def schedule(requests):
    """The most money, and who gets a yes.
    Everyone leaves after they arrive."""
    people = sorted(requests,
                    key=lambda r: r[1])
    ends = [end for _, end, _ in people]
    best, fits = [0], []
    for start, _, price in people:
        # whoever is gone by `start` fits
        k = bisect_right(ends, start)
        fits.append(k)
        best.append(max(best[-1],
                        price + best[k]))
    yes, k = [], len(people)
    while k:
        if best[k] == best[k - 1]:
            k -= 1
        else:
            yes.append(people[k - 1])
            k = fits[k - 1]
    return best[-1], yes[::-1]

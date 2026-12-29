from bisect import bisect_right

def schedule(requests):
    """The most money, and whom to say yes to.
    Everyone leaves after they arrive."""
    people = sorted(requests, key=lambda r: r[1])
    ends = [end for _, end, _ in people]
    best, fits = [0], []
    for k, (start, _, price) in enumerate(people):
        # whoever is gone by `start` fits
        fits.append(bisect_right(ends, start))
        best.append(max(best[k],
                        price + best[fits[k]]))
    yes, k = [], len(people)
    while k:
        if best[k] == best[k - 1]:
            k -= 1
        else:
            yes.append(people[k - 1])
            k = fits[k - 1]
    return best[-1], yes[::-1]

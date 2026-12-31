from bisect import bisect_right

def schedule(requests):
    """The best total and the requests
    accepted. Each has start < end."""
    people = sorted(requests,
                    key=lambda r: r[1])
    ends = [end for _, end, _ in people]
    best, fits = [0], []
    for start, _, price in people:
        # k requests end by `start`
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

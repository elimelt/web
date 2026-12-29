from heapq import heappop, heappush


def routes(links, me):
    """Cost and next hop to every router I can reach.

    links[a][b] is what a and b report for their link.
    """
    final = {}
    found = [(0, me, None)]
    while found:
        cost, router, first = heappop(found)
        if router in final:
            continue
        final[router] = cost, first
        for other, link in links[router].items():
            hop = other if router == me else first
            heappush(found, (cost + link, other, hop))
    return final

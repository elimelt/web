def max_rectangle(A):
    n = len(A)
    memo = {}
    # pf[x][y]: the first y numbers of row x
    pf = [[0] * (n + 1)
          for _ in range(n + 1)]
    for x in range(1, n + 1):
        for y in range(1, n + 1):
            pf[x][y] = (pf[x][y - 1]
                        + A[x - 1][y - 1])

    def row_sum(x, y1, y2):
        return pf[x][y2] - pf[x][y1 - 1]

    def g(y1, y2):
        if y1 > y2:
            return 0
        if (y1, y2) in memo:
            return memo[y1, y2]
        best = max(g(y1 + 1, y2),
                   g(y1, y2 - 1))
        curr = 0
        for x in range(1, n + 1):
            curr += row_sum(x, y1, y2)
            curr = max(curr, 0)
            best = max(best, curr)
        memo[y1, y2] = best
        return best

    return g(1, n)

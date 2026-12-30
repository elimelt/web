def knapsack_rec(W, w, v):
    M = [[-1] * (W + 1)
         for _ in range(len(w) + 1)]

    def dp(i, cap):
        if i == 0:
            return 0
        if M[i][cap] == -1:
            best = dp(i - 1, cap)
            left = cap - w[i - 1]
            if left >= 0:
                best = max(best, v[i - 1]
                           + dp(i - 1, left))
            M[i][cap] = best
        return M[i][cap]

    return dp(len(w), W)

def knapsack_it(W, w, v):
    n = len(w)
    M = [[0] * (W + 1)
         for _ in range(n + 1)]
    for i in range(1, n + 1):
        for j in range(W + 1):
            best = M[i - 1][j]
            left = j - w[i - 1]
            if left >= 0:
                best = max(best, v[i - 1]
                           + M[i - 1][left])
            M[i][j] = best
    return M[n][W]

def knapsack_one_row(W, w, v):
    best = [0] * (W + 1)
    for wi, vi in zip(w, v):
        # downwards, so best[c - wi] is
        # still from before this item
        for c in range(W, wi - 1, -1):
            best[c] = max(
                best[c], vi + best[c - wi])
    return best[W]

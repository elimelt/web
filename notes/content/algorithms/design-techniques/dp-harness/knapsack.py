def knapsack_rec(W, w, v):
    M = [[-1] * (W + 1) for _ in range(len(w) + 1)]

    def dp(i, cap):
        if i == 0 or cap == 0:
            return 0
        if M[i][cap] == -1:
            M[i][cap] = dp(i - 1, cap)
            if w[i - 1] <= cap:
                rest = dp(i - 1, cap - w[i - 1])
                M[i][cap] = max(M[i][cap], v[i - 1] + rest)
        return M[i][cap]

    return dp(len(w), W)

def knapsack_it(W, w, v):
    n = len(w)
    M = [[0] * (W + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        for j in range(1, W + 1):
            M[i][j] = M[i - 1][j]
            if w[i - 1] <= j:
                rest = M[i - 1][j - w[i - 1]]
                M[i][j] = max(M[i][j], v[i - 1] + rest)
    return M[n][W]

def knapsack_one_row(W, w, v):
    best = [0] * (W + 1)
    for wi, vi in zip(w, v):
        # downwards, so best[c - wi] is still
        # the entry from before this item
        for c in range(W, wi - 1, -1):
            best[c] = max(best[c], vi + best[c - wi])
    return best[W]

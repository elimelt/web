def min_dist_td(X, K):
    X = sorted(X)
    N = len(X)
    if K >= N:
        return 0
    dp = {}

    def f(n, k):
        # villages 1..n and k offices,
        # the last of them in village n
        if n <= k:
            return 0
        if (n, k) in dp:
            return dp[n, k]
        if k == 1:
            dp[n, k] = sum(
                X[n - 1] - X[i - 1]
                for i in range(1, n))
        else:
            dp[n, k] = min(
                f(i, k - 1) + between(i, n)
                for i in range(k - 1, n))
        return dp[n, k]

    def between(i, n):
        return sum(min(X[n - 1] - x,
                       x - X[i - 1])
                   for x in X[i:n - 1])

    def c(i):
        return f(i, K) + sum(
            X[j - 1] - X[i - 1]
            for j in range(i + 1, N + 1))

    return min(c(i)
               for i in range(K, N + 1))

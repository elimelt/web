from bisect import bisect_left

def LIS(X):
    dp = []
    for j, x in enumerate(X):
        dp.append(1 + max((dp[k] for k in range(j)
                           if X[k] < x), default=0))
    return max(dp, default=0)

def lis_length(X):
    # tails[k]: the smallest number that ends an
    # increasing subsequence of length k + 1
    tails = []
    for x in X:
        k = bisect_left(tails, x)
        tails[k:k + 1] = [x]
    return len(tails)

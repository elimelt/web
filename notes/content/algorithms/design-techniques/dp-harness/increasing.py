from bisect import bisect_left

def LIS(X):
    dp = []
    for j, x in enumerate(X):
        before = [dp[k] for k in range(j)
                  if X[k] < x]
        dp.append(max(before, default=0) + 1)
    return max(dp, default=0)

def lis_length(X):
    # tails[k]: the smallest last number of
    # any increasing k + 1 numbers so far
    tails = []
    for x in X:
        k = bisect_left(tails, x)
        tails[k:k + 1] = [x]
    return len(tails)

PAIR = {"A": "U", "U": "A",
        "C": "G", "G": "C"}

def ssi(B):
    N = len(B)
    dp = [[0] * N for _ in range(N)]
    # a pair encloses four bases or more
    for length in range(6, N + 1):
        for i in range(N - length + 1):
            j = i + length - 1
            best = dp[i][j - 1]
            for t in range(i, j - 4):
                if PAIR[B[t]] == B[j]:
                    new = 1 + dp[t+1][j-1]
                    if t > i:
                        new += dp[i][t-1]
                    best = max(best, new)
            dp[i][j] = best
    return dp[0][N - 1] if N else 0

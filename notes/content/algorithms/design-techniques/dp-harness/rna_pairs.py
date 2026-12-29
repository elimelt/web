PAIR = {"A": "U", "U": "A",
        "C": "G", "G": "C"}

def ssi(B):
    N = len(B)
    dp = [[0] * N for _ in range(N)]
    # a pair closes over at least four bases
    for length in range(6, N + 1):
        for i in range(N - length + 1):
            j = i + length - 1
            dp[i][j] = dp[i][j - 1]
            for t in range(i, j - 4):
                if PAIR[B[t]] == B[j]:
                    left = (dp[i][t - 1]
                            if t > i else 0)
                    inside = dp[t + 1][j - 1]
                    dp[i][j] = max(
                        dp[i][j],
                        1 + left + inside)
    return dp[0][N - 1] if N else 0

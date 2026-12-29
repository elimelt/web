A, B = 0, 1

def num_strings(n, ka, kb):
    dp = [[None, None]
          for _ in range(n + 1)]

    def f(i, c):
        if i == 1:
            return 1
        if dp[i][c] is not None:
            return dp[i][c]
        kc = ka if c == A else kb
        notc = A if c == B else B
        if i <= kc:
            dp[i][c] = (f(i - 1, notc)
                        + f(i - 1, c))
        else:
            dp[i][c] = sum(
                f(i - j, notc)
                for j in range(1, kc + 1))
        return dp[i][c]

    return f(n, A) + f(n, B)

def align_cost(x, y, gap=1, mismatch=1):
    m, n = len(x), len(y)
    M = [[j * gap for j in range(n + 1)]]
    for i in range(1, m + 1):
        M.append([i * gap])
        for j in range(1, n + 1):
            same = x[i - 1] == y[j - 1]
            M[i].append(min(
                M[i - 1][j - 1] + (0 if same else mismatch),
                M[i - 1][j] + gap,
                M[i][j - 1] + gap))
    return M

def alignment(x, y, gap=1, mismatch=1):
    M = align_cost(x, y, gap, mismatch)
    top, bottom = "", ""
    i, j = len(x), len(y)
    while i or j:
        pair = 0 if x[i - 1:i] == y[j - 1:j] else mismatch
        if i and j and M[i][j] == M[i - 1][j - 1] + pair:
            i, j = i - 1, j - 1
            top, bottom = x[i] + top, y[j] + bottom
        elif i and M[i][j] == M[i - 1][j] + gap:
            i -= 1
            top, bottom = x[i] + top, "-" + bottom
        else:
            j -= 1
            top, bottom = "-" + top, y[j] + bottom
    return top, bottom

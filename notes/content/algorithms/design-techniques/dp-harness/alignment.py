def align_cost(x, y, gap=1, mismatch=1):
    m, n = len(x), len(y)
    M = [[j * gap for j in range(n + 1)]]
    for i in range(1, m + 1):
        M.append([i * gap])
        for j in range(1, n + 1):
            same = x[i - 1] == y[j - 1]
            pair = 0 if same else mismatch
            M[i].append(min(
                M[i - 1][j - 1] + pair,
                M[i - 1][j] + gap,
                M[i][j - 1] + gap))
    return M

def alignment(x, y, gap=1, mismatch=1):
    M = align_cost(x, y, gap, mismatch)
    top, bottom = "", ""
    i, j = len(x), len(y)
    while i or j:
        # the letters in this column
        a, b = x[i - 1:i], y[j - 1:j]
        pair = 0 if a == b else mismatch
        c = M[i][j]
        diagonal = M[i - 1][j - 1] + pair
        if i and j and c == diagonal:
            i, j = i - 1, j - 1
        elif i and c == M[i - 1][j] + gap:
            i, b = i - 1, "-"
        else:
            j, a = j - 1, "-"
        top, bottom = a + top, b + bottom
    return top, bottom

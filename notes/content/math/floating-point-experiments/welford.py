"""Mean and variance in one pass, and the merge of two parts."""


def welford(xs):
    n, mean, m2 = 0, 0.0, 0.0
    for x in xs:
        n += 1
        d = x - mean
        mean += d / n
        m2 += d * (x - mean)
    return n, mean, m2  # variance m2 / (n - 1)


def merge(a, b):
    """Chan, Golub and LeVeque: the same three numbers for both parts together."""
    (na, ma, sa), (nb, mb, sb) = a, b
    n, d = na + nb, mb - ma
    return n, ma + d * nb / n, sa + sb + d * d * na * nb / n

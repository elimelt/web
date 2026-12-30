from math import ceil, log, sqrt


def project(points, k, rng):
    """k numbers for each row of points."""
    d = points.shape[1]
    matrix = rng.standard_normal((d, k))
    return points @ matrix / sqrt(k)


def numbers_needed(n, error, risk):
    """A k for n points.

    No distance is off by more than
    the share `error`, except with
    probability `risk`.
    """
    rate = error**2 - error**3 / 3
    return ceil(log(n * n / risk) / rate)

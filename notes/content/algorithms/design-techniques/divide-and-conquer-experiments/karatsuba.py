def karatsuba(x, y, cutoff=64):
    """Product of two nonnegative ints."""
    n = max(x.bit_length(), y.bit_length())
    if n <= cutoff:
        return x * y
    h = n // 2
    x1, x0 = x >> h, x % (1 << h)
    y1, y0 = y >> h, y % (1 << h)
    high = karatsuba(x1, y1, cutoff)
    low = karatsuba(x0, y0, cutoff)
    both = karatsuba(x1 + x0, y1 + y0, cutoff)
    cross = both - high - low
    return (high << 2 * h) + (cross << h) + low

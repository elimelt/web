def bisection(f, a, b, eps):
    """A point within eps of a root,
    if f(a) <= 0 <= f(b)."""
    m = (a + b) / 2
    if b - a < eps or m in (a, b):
        return a
    if f(m) < 0:
        return bisection(f, m, b, eps)
    return bisection(f, a, m, eps)

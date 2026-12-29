def bisection(f, a, b, eps):
    """A point within eps of a root; f(a) <= 0 <= f(b)."""
    if b - a < eps:
        return a
    m = (a + b) / 2
    if f(m) < 0:
        return bisection(f, m, b, eps)
    return bisection(f, a, m, eps)

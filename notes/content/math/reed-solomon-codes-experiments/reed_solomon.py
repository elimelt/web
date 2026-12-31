"""Reed-Solomon codes over the 256 values of a byte, small enough to read.

A field is a tuple (size, add, sub, mul, inv), so that the same code also runs
on the numbers modulo 7. The checks are in checks.py.
"""
from collections import namedtuple

Field = namedtuple("Field", "size add sub mul inv")


def multiply(a, b, m=0x11d):
    """The product of two bytes as polynomials over {0, 1}, modulo m."""
    product = 0
    while b:
        if b & 1:
            product ^= a      # add a, once for each 1 in b
        a <<= 1               # a times z
        if a & 0x100:
            a ^= m            # z^8 is present: subtract m
        b >>= 1
    return product


exp, log = [0] * 255, [0] * 256
power = 1
for i in range(255):
    exp[i], log[power] = power, i
    power = multiply(power, 2)


def fast(a, b):
    return exp[(log[a] + log[b]) % 255] if a and b else 0


def modulo(p):
    return Field(p, lambda a, b: (a + b) % p, lambda a, b: (a - b) % p,
                 lambda a, b: a * b % p, lambda a: pow(a, -1, p))


BYTES = Field(256, lambda a, b: a ^ b, lambda a, b: a ^ b, fast,
              lambda a: exp[-log[a] % 255])


def value(f, coefficients, x):
    """Horner's rule; the constant term comes first."""
    y = 0
    for c in reversed(coefficients):
        y = f.add(f.mul(y, x), c)
    return y


def through(f, points, x):
    """The value at x of the lowest polynomial through the points (Lagrange)."""
    total = 0
    for a, y in points:
        for b, _ in points:
            if b != a:
                y = f.mul(y, f.mul(f.sub(x, b), f.inv(f.sub(a, b))))
        total = f.add(total, y)
    return total


def encode(f, data, n):
    """The data are the values at 0 to k - 1, and n - k more are added."""
    points = list(enumerate(data))
    return data + [through(f, points, x) for x in range(len(data), n)]


def solve(f, rows):
    """One solution of the linear equations; the last column is the right side."""
    rows, width, pivots = [r[:] for r in rows], len(rows[0]) - 1, []
    for col in range(width):
        r = len(pivots)
        pick = next((i for i in range(r, len(rows)) if rows[i][col]), None)
        if pick is None:
            continue
        rows[r], rows[pick] = rows[pick], rows[r]
        scale = f.inv(rows[r][col])
        rows[r] = [f.mul(scale, v) for v in rows[r]]
        for i in range(len(rows)):
            if i != r and rows[i][col]:
                c = rows[i][col]
                rows[i] = [f.sub(v, f.mul(c, w)) for v, w in zip(rows[i], rows[r])]
        pivots.append(col)
    if any(row[width] for row in rows[len(pivots):]):
        return None
    out = [0] * width
    for r, col in enumerate(pivots):
        out[col] = rows[r][width]
    return out


def divide(f, a, b):
    """Quotient and remainder of polynomials; b's last coefficient is 1."""
    a, q = a[:], [0] * max(1, len(a) - len(b) + 1)
    for i in range(len(a) - len(b), -1, -1):
        q[i] = a[i + len(b) - 1]
        for j, c in enumerate(b):
            a[i + j] = f.sub(a[i + j], f.mul(q[i], c))
    return q, a


def decode(f, word, k):
    """The codeword within reach of word, where None marks an erasure.

    Welch and Berlekamp: E is zero at the wrong places, and Q = P E. Then
    Q(x) = y E(x) at every place, right or wrong, which is linear in the
    coefficients of Q (k + t of them) and of E (t, since its first is 1).
    """
    known = [(x, y) for x, y in enumerate(word) if y is not None]
    t = (len(known) - k) // 2
    if t < 0:
        return None
    rows = []
    for x, y in known:
        powers = [1]
        for _ in range(k + t):
            powers.append(f.mul(powers[-1], x))
        rows.append(powers[:k + t] + [f.sub(0, f.mul(y, p)) for p in powers[:t]] + [f.mul(y, powers[t])])
    found = solve(f, rows)
    if found is None:
        return None
    p, rest = divide(f, found[:k + t], found[k + t:] + [1])
    if any(rest) or any(p[k:]):
        return None
    return [value(f, p, x) for x in range(len(word))]

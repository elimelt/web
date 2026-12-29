from hashlib import blake2b

def h(r, x):
    """64 random-looking bits, new ones for each row r."""
    d = blake2b(x.encode(), digest_size=8, salt=bytes([r]))
    return int.from_bytes(d.digest(), "big")

def sketch(stream, rows, width, value, combine):
    T = [[0] * width for _ in range(rows)]
    for x in stream:
        for r in range(rows):
            v = h(r, x)
            j = v % width
            T[r][j] = combine(T[r][j], value(v))
    return T

def rank(v):
    """Zero bits at the start of v, plus one."""
    return 65 - v.bit_length()

def distinct(T, alpha=0.7213):
    m = len(T[0])
    mean = m / sum(2.0 ** -c for c in T[0])
    return alpha * m * mean

def count(T, x):
    return min(row[h(r, x) % len(row)]
               for r, row in enumerate(T))

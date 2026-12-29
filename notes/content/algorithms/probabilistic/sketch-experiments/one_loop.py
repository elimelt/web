from hashlib import blake2b

def h(r, x):
    """64 bits, different for each row."""
    d = blake2b(x.encode(), digest_size=8,
                salt=bytes([r])).digest()
    return int.from_bytes(d, "big")

def sketch(stream, rows, width,
           value, combine):
    T = [[0] * width for _ in range(rows)]
    for x in stream:
        for r, row in enumerate(T):
            v = h(r, x)
            j = v % width
            row[j] = combine(row[j],
                             value(v))
    return T

def rank(v):
    """Leading zeros of v, plus one."""
    return 65 - v.bit_length()

def distinct(T, alpha=0.7213):
    m = len(T[0])
    mean = m / sum(2.0 ** -c for c in T[0])
    return alpha * m * mean

def count(T, x):
    return min(row[h(r, x) % len(row)]
               for r, row in enumerate(T))

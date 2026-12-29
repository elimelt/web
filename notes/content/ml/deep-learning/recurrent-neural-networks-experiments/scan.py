"""All states of h = a * h + b at once, in log2(n) rounds, when no a or b needs h.

  python3 scan.py     # checks it against the loop, with a GRU's 1 - z and z * new as a and b
"""

import numpy as np


def loop(a, b):
    h, states = 0, []
    for t in range(len(a)):
        h = a[t] * h + b[t]
        states.append(h)
    return np.array(states)


def scan(a, b):
    a, b, done = a.copy(), b.copy(), 1
    while done < len(a):
        # a2 * (a1*h + b1) + b2 is again a*h + b
        b[done:] = a[done:] * b[:-done] + b[done:]
        a[done:] = a[done:] * a[:-done]
        done *= 2
    return b


if __name__ == "__main__":
    rng = np.random.default_rng(0)
    for n in [1, 2, 3, 50, 64, 1000]:
        z = 1 / (1 + np.exp(-rng.normal(-2, 1, (n, 8))))
        new = rng.normal(size=(n, 8))
        a, b = 1 - z, z * new
        assert np.allclose(scan(a, b), loop(a, b), rtol=1e-12, atol=1e-12)
    print("scan agrees with loop")

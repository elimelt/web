from cmath import phase, pi
from math import degrees


def divider(top, bottom):
    return bottom / (top + bottom)


def parallel(a, b):
    return a * b / (a + b)


# lecture 4, bare and loaded
print(120 * divider(1, 10))
print(120 * divider(1, parallel(10, 10)))

# lecture 5, loaded with 6k
print(12 * divider(4e3, parallel(12e3, 6e3)))

# lecture 6, at 1 kHz
w = 2 * pi * 1000
gain = divider(2200, 1 / (1j * w * 100e-9))
print(abs(gain), degrees(phase(gain)))

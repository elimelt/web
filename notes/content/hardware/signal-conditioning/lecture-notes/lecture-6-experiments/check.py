"""Recomputes the numbers printed in lecture 6. python3 check.py > check.txt"""
from cmath import phase
from math import degrees, exp, pi, sqrt

R, C = 2200, 100e-9
w = 2 * pi * 1000
zc = 1 / (1j * w * C)
c, r = zc / (R + zc), R / (R + zc)
print("Z_C", zc, "R + Z_C", abs(R + zc), degrees(phase(R + zc)))
print("capacitor", abs(c), degrees(phase(c)), " resistor", abs(r), degrees(phase(r)), " sum", abs(c) + abs(r))
print("behind, ahead in ms:", -degrees(phase(c)) / 360, degrees(phase(r)) / 360)
print("at the source's peak:", r.real, c.real)
print("cutoff", 1 / (2 * pi * R * C), " RC", R * C, " after RC", 1 - exp(-1))
for f in (100, 1000, 10e3):
    g = 1 / (1 + 2j * pi * f * R * C)
    print(f"{f:.0f} Hz: capacitor {abs(g):.3f}, resistor {abs(1 - g):.3f}, f_c/f {1 / (2 * pi * R * C) / f:.3f}")

# the exercise: 10 kOhm, cutoff 6 Hz, hum at 60 Hz, signal up to 5 Hz
print("C for 6 Hz:", 1 / (2 * pi * 10e3 * 6))
for f in (5, 60):
    print(f"{f} Hz: {1 / sqrt(1 + (f / 6) ** 2):.3f}")

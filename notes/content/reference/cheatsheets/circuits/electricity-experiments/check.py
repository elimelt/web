"""Every number on the page, worked out again with numpy or by hand."""
import cmath
import math

import numpy as np

# 9 V behind 1 kΩ and 5 V behind 2 kΩ, joined at a node with 2 kΩ to ground.
# Volts, kilohms, milliamps. Full modified nodal analysis, sources included.
A = np.array([
    [1, 0, -1, 1, 0],
    [0, 0.5, -0.5, 0, 1],
    [-1, -0.5, 2, 0, 0],
    [1, 0, 0, 0, 0],
    [0, 1, 0, 0, 0],
])
a, b, v, i9, i5 = np.linalg.solve(A, [0, 0, 0, 9, 5])
print("node", v, "out of 9 V", -i9, "out of 5 V", -i5, "to ground", v / 2)
powers = {"9 V": 9 * i9, "5 V": 5 * i5, "1k": (9 - v) ** 2,
          "2k at 5 V": (5 - v) ** 2 / 2, "2k to ground": v**2 / 2}
print({k: round(p, 5) for k, p in powers.items()}, "sum", sum(powers.values()))

par = lambda x, y: x * y / (x + y)
print("1k, 2k in parallel", par(1, 2), "and another 2k", par(par(1, 2), 2))
print("3 mA split, through the 1k", 3 * 2 / (1 + 2))
print("divider, 5 V branch gone", 9 * 2 / 3)
print("9 V alone", 9 * par(2, 2) / (1 + par(2, 2)))
print("5 V alone", 5 * par(1, 2) / (2 + par(1, 2)))
vth, rth = (9 / 1 + 5 / 2) / (1 / 1 + 1 / 2), par(1, 2)
print("Thevenin", vth, rth, "into 2k", vth * 2 / (2 + rth))
print("short at the node", 9 / 1 + 5 / 2, "=", vth / rth)
print("two loops", np.linalg.solve([[3, 2], [2, 4]], [9, 5]))
print("share of 3.25 mA to ground if 5 V were a wire", 4.5 * 2 / 4)

z = 1000 + 1 / (1j * 1000 * 1e-6)
i = 1 / z
print("Z", abs(z), math.degrees(cmath.phase(z)))
print("I mA", abs(i) * 1e3, math.degrees(cmath.phase(i)))
print("average uW", 0.5 * i.conjugate().real * 1e6, "without cos", 0.5 * abs(i) * 1e6)
print("Vr, Vc", abs(i * 1000), abs(i / (1j * 1000 * 1e-6)))

"""The NumPy fold of the note. Written for NumPy 2.5."""

import numpy as np

A = np.array([[3.0, 1.0], [1.0, 3.0]])
lam, P = np.linalg.eig(A)
print(lam)
# [4.+0.j 2.+0.j]

# Split, scale, add up: ten steps.
c = np.linalg.solve(P, [1.0, 0.0])
print((P @ (lam**10 * c)).real)
# [524800. 523776.]

# One direction is missing. No warning.
J = np.array([[1.0, 1.0], [0.0, 1.0]])
lam, P = np.linalg.eig(J)
print(f"{np.linalg.cond(P):.0e}")
# 9e+15

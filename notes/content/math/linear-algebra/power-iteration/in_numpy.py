"""The NumPy fold of the note. Written for NumPy 2.5."""

import numpy as np

A = np.array([[3.0, 1.0], [1.0, 3.0]])
lam, P = np.linalg.eig(A)
print(lam)
# [4.+0.j 2.+0.j]

# Split, scale, add up: A ten times on (1, 0).
c = np.linalg.solve(P, [1.0, 0.0])
print((P @ (lam**10 * c)).real)
# [524800. 523776.]

# A is symmetric, so eigh will do.
lam, Q = np.linalg.eigh(A)
print(lam)
# [2. 4.]

# A direction is missing here. eig doesn't say.
lam, P = np.linalg.eig([[1.0, 1.0], [0.0, 1.0]])
print(f"{np.linalg.cond(P):.0e}")
# 9e+15

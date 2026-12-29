"""How much should Harry Potter 1 and 3 count for 2, one at a time and together?  python3 votes.py ratings.csv

The least-squares weights of EASE for three books only, with its penalty of 100.
"""
import sys
import numpy as np
from common import load

u, i, _ = load(sys.argv[1])
one, two, three = (set(u[i == b - 1]) for b in (2, 23, 18))
G = np.array([[len(one), len(one & three)], [len(one & three), len(three)]]) + 100 * np.eye(2)
y = np.array([len(one & two), len(three & two)])
print("alone", (y / np.diag(G)).round(2), "together", np.linalg.solve(G, y).round(2))

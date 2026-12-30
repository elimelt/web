"""Two facts about the data that the text leans on.  python3 shelves.py ratings.csv to_read.csv

How many empty cells hold a book that the reader wants to read, and does the file's order look like reading order?
"""
import sys
import numpy as np
from common import NI, NU, load

u, i, r = load(sys.argv[1])
want = np.loadtxt(sys.argv[2], delimiter=",", skiprows=1, dtype=np.int64) - 1
rated = np.zeros(NU * NI, bool)
rated[u.astype(np.int64) * NI + i] = True
print("wanted", len(want), "by", len(np.unique(want[:, 0])), "readers; not rated:", int((~rated[want[:, 0] * NI + want[:, 1]]).sum()))
row = np.arange(len(r))
for name, a, b in (("Harry Potter 2 and 3", 23, 18), ("Harry Potter 6 and 7", 27, 25)):
    x, y = np.full(NU, -1), np.full(NU, -1)
    x[u[i == a - 1]], y[u[i == b - 1]] = row[i == a - 1], row[i == b - 1]
    both = (x >= 0) & (y >= 0)
    print(name, "readers with both", int(both.sum()), "later volume first:", round(float((x > y)[both].mean()), 3))

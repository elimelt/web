"""A random corner of the ratings table, for the first figure.  python3 corner.py ratings.csv > corner.json"""
import json, sys
import numpy as np
from common import NI, NU, load

u, i, r = load(sys.argv[1])
g = np.random.default_rng(0)
readers = np.sort(g.choice(NU, 25, replace=False))
books = np.sort(g.choice(NI, 40, replace=False))
k = np.isin(u, readers) & np.isin(i, books)
cells = sorted([int(np.searchsorted(readers, a)), int(np.searchsorted(books, b)), int(c)] for a, b, c in zip(u[k], i[k], r[k]))
json.dump(dict(readers=(readers + 1).tolist(), books=(books + 1).tolist(), cells=cells), sys.stdout, separators=(",", ":"))

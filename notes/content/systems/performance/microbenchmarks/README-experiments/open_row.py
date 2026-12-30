"""How often does a random walk over 4 GiB find its DRAM row already open?

Addresses only, nothing is timed. A bank keeps its last row open until another
one is wanted, which is the best case for the walk.
Run: python3 open_row.py > open_row.txt"""
import numpy as np

rng = np.random.default_rng(1)
ARRAY = 4 << 30
LOADS = 4_000_000

for name, banks, row_bytes in (
    ("64 banks, 4 KB rows (1 channel of DDR5, 1 rank)", 64, 4096),
    ("256 banks, 4 KB rows (2 channels, 2 ranks)", 256, 4096),
    ("256 banks, 8 KB rows", 256, 8192),
):
    rows = ARRAY // row_bytes
    row = rng.integers(0, rows, LOADS)
    order = np.lexsort((np.arange(LOADS), row % banks))  # each bank's loads, in time order
    r = row[order]
    # The same row twice in a row within one bank. A row belongs to one bank.
    found = int((r[1:] == r[:-1]).sum())
    print(f"{name}: {found / LOADS:.6f} counted, {banks / rows:.6f} = 1 in {rows // banks}")

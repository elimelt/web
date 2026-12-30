#!/usr/bin/env python3
"""The rule printed in the note, checked against every recorded cell where the bytes overlap."""
import json
from pathlib import Path


def forwards(s, l, d):
    """Load l bytes, starting d bytes into a store of s."""
    if d < 0 or d + l > s:
        return False
    if s <= 8:
        return True
    if l >= 8 and d % l != 0:
        return False
    if l < 16 and d + l > 32:
        return False
    crosses = d % 8 + l > 8
    return l >= 8 or not crosses or (l, d) == (2, 7)


if __name__ == "__main__":
    grid = json.loads((Path(__file__).parent / "summary.json").read_text())["grid"]
    inside = over = 0
    for key, cells in grid.items():
        s, l = map(int, key.split("x"))
        for d in range(1 - l, s):
            assert forwards(s, l, d) == (cells[d + l][0] < 12), (s, l, d)
            inside += 0 <= d <= s - l
            over += not 0 <= d <= s - l
    print(f"agrees with {inside} loads inside a store and {over} that hang over an edge")

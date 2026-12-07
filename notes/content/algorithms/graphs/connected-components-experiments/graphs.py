"""Build the three undirected edge streams used in the measurements.

Each graph is written as a little-endian binary file: uint32 n, uint32 m,
then m pairs of uint32 (u, v), in the graph's natural order (the order the
source lists the edges). Vertices are 0 .. n-1.

  python3 -I graphs.py words WORDS_ALPHA_TXT out/words.bin
  python3 -I graphs.py musae GIT_EDGES_CSV  out/github.bin
  python3 -I graphs.py commits BARE_REPO     out/commits.bin
"""
import struct
import subprocess
import sys
from collections import defaultdict


def write(path, n, edges):
    with open(path, "wb") as f:
        f.write(struct.pack("<II", n, len(edges)))
        f.write(struct.pack(f"<{2 * len(edges)}I", *(x for e in edges for x in e)))
    print(f"{path}: n={n} m={len(edges)}")


def words(path, length=5):
    """Word-ladder graph: words of one length, joined when they differ in one letter.

    Vertices are numbered in alphabetical order; edges are listed in
    lexicographic order of (u, v) with u < v.
    """
    with open(path) as f:
        ws = sorted({w.strip() for w in f if len(w.strip()) == length and w.strip().isalpha()})
    index = {w: i for i, w in enumerate(ws)}
    buckets = defaultdict(list)
    for w in ws:
        for i in range(length):
            buckets[w[:i] + "_" + w[i + 1:]].append(index[w])
    edges = set()
    for b in buckets.values():
        for i in range(len(b)):
            for j in range(i + 1, len(b)):
                edges.add((min(b[i], b[j]), max(b[i], b[j])))
    return len(ws), sorted(edges)


def musae(path):
    """MUSAE GitHub developer network (Rozemberczki et al. 2021), edges in file order."""
    edges = []
    with open(path) as f:
        next(f)
        for line in f:
            a, b = line.split(",")
            edges.append((int(a), int(b)))
    n = 1 + max(max(e) for e in edges)
    return n, edges


def commits(repo):
    """CPython commit graph: one edge per (commit, parent), in `git rev-list` order (tip first)."""
    out = subprocess.run(["git", "-C", repo, "rev-list", "--parents", "main"], capture_output=True, text=True, check=True).stdout
    ids, edges = {}, []
    rows = [line.split() for line in out.splitlines()]
    for row in rows:
        ids.setdefault(row[0], len(ids))
    for row in rows:
        for p in row[1:]:
            edges.append((ids[row[0]], ids[p]))
    return len(ids), edges


if __name__ == "__main__":
    kind, src, dst = sys.argv[1:4]
    n, edges = {"words": words, "musae": musae, "commits": commits}[kind](src)
    write(dst, n, edges)

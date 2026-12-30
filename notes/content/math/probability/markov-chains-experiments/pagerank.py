"""A reader who follows links on this site, with and without jumps. Exact linear algebra.
    python3 pagerank.py > pagerank.txt     reads site-links.json (made by site-links.mjs)
"""
import json
from pathlib import Path

import numpy as np
from scipy.sparse.csgraph import connected_components

d = json.loads(Path(__file__).with_name("site-links.json").read_text())
names = [t for _, t in d["notes"]]
urls = [u for u, _ in d["notes"]]
n = len(names)
A = np.zeros((n, n))
for a, b in d["links"]:
    A[a, b] = 1
out, into = A.sum(1), A.sum(0)
print(f"{n} notes, {int(A.sum())} links ({d['taken']}); notes without a link to another note: {(out == 0).sum()}, never linked to: {(into == 0).sum()}")
Q = A / out[:, None]

_, comp = connected_components(A, connection="strong")
for c in set(comp):
    m = np.where(comp == c)[0]
    if A[m].sum() == A[np.ix_(m, m)].sum():
        w = np.linalg.eigvals(Q[np.ix_(m, m)])
        around = int(round((abs(abs(w) - 1) < 1e-9).sum()))
        print(f"a group that no link leaves: {len(m)} notes, period {around}", [names[i] for i in m] if len(m) < 5 else "")
        if len(m) < 5:
            print("   linked to from outside:", int(A[:, m].sum() - A[np.ix_(m, m)].sum()))

closed = [k for k in range(n) if A[comp == comp[k]].sum() == A[np.ix_(comp == comp[k], comp == comp[k])].sum()]
print("notes that can be left but not returned to:", n - len(closed))

# ---- with jumps
J = 0.15
P = (1 - J) * Q + J / n
pi = np.linalg.lstsq(np.vstack([P.T - np.eye(n), np.ones(n)]), np.r_[np.zeros(n), 1], rcond=None)[0]
print(f"settled shares: residual {abs(pi @ P - pi).max():.1e}, sum {pi.sum():.12f}")
print("the ten most visited: share, times an equal share, links in")
for i in np.argsort(-pi)[:10]:
    print(f"  {100 * pi[i]:.2f}%  {n * pi[i]:.1f}x  {int(into[i])}  {names[i]}  {urls[i]}")
print("the ten most linked to:")
for i in np.argsort(-into, kind="stable")[:10]:
    print(f"  {int(into[i])}  {100 * pi[i]:.2f}%  {names[i]}")
i = int(np.argmax(pi))
print(f"mean steps between two visits to the first: {1 / pi[i]:.1f}")
# first-return time solved directly, as a check on 1/pi
R = P.copy(); R[:, i] = 0
hit = np.linalg.solve(np.eye(n) - R, np.ones(n))
print(f"  the same from the linear system: {1 + R[i] @ hit:.1f}")
w = np.sort(abs(np.linalg.eigvals(P)))[::-1]
print("largest eigenvalues in absolute value:", w[:5].round(4))
pair = [k for k in range(n) if (comp == comp[k]).sum() == 2 and A[k].sum() == A[k, comp == comp[k]].sum()]
rest = [k for k in range(n) if k not in pair]
D = np.eye(n)
print("steps: worst start in the closed pair, worst start elsewhere, 0.85^t")
for t in range(1, 41):
    D = D @ P
    far = abs(D - pi).sum(1) / 2
    if t in (1, 2, 5, 10, 15, 20, 29, 30, 40):
        print(f"{t:3d} {far[pair].max():.5f} {far[rest].max():.5f} {0.85 ** t:.5f}")
print(f"0.85^52 = {0.85 ** 52:.5f}; the average share 1/{n} = {1 / n:.5f}")
print("mean steps until a jump:", round(1 / J, 2))

# ---- the same notes, links taken both ways, no jumps: shares go with the number of links
U = ((A + A.T) > 0).astype(float)
_, part = connected_components(U)
m = np.where(part == np.bincount(part).argmax())[0]
V = U[np.ix_(m, m)]
deg = V.sum(1)
W = V / deg[:, None]
s = deg / deg.sum()
print(f"\nlinks both ways, the {len(m)} notes that hang together: {int(deg.sum() / 2)} links; deg/2m is stationary: {abs(s @ W - s).max():.1e}")
k = int(np.argmax(deg))
print(f"most linked: {names[m[k]]}, {int(deg[k])} links, share {100 * s[k]:.2f}%, back after {1 / s[k]:.1f} steps on average")
R = W.copy(); R[:, k] = 0
print("  the same from the linear system:", round(float(1 + R[k] @ np.linalg.solve(np.eye(len(m)) - R, np.ones(len(m)))), 1))
one = int(np.argmin(deg))
print(f"a note with {int(deg[one])} link: back after {1 / s[one]:.0f} steps")

print("\nwhere the visits to two notes come from: share of all steps, from which note, how many links that note has")
for word in ("Little's Law", "Transmission Control Protocol"):
    j = next(i for i, t in enumerate(names) if t.startswith(word))
    flow = (1 - J) * pi * Q[:, j]
    print(names[j], f"{100 * pi[j]:.2f}%, the notes that link to it have {out[A[:, j] > 0].mean():.1f} links and {100 * pi[A[:, j] > 0].mean():.2f}% of the visits on average")
    for i in np.argsort(-flow)[:6]:
        print(f"   {100 * flow[i]:.3f}%  {names[i]} ({int(out[i])} links)")

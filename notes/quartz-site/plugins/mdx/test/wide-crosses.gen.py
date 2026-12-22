"""NumPy reference for the WideCrosses figure: draws the same simulated
ratings (a Python port of the site's mulberry32 generator and the figure's
sampling order) and trains the wide-only, deep-only and joint models with
full-batch Adam written with NumPy arrays, for several sets of crosses.
Writes wide-crosses.fixture.json.

Usage: python3 -I wide-crosses.gen.py   (from this directory)
"""
import json, math
import numpy as np

GENRES = 8
MU, TASTE = -0.3, 1.6
ALPHA = np.array([-0.2, 0.1, 0, -0.3, 0.2, 0.1, -0.1, 0.2])
BETA = np.array([0.1, 0.3, 0, -0.4, -0.1, 0.2, -0.2, 0])
DELTA = {(4, 5): 1.6, (6, 1): -1.4, (0, 6): 1.2}
UNSEEN = {(0, 3), (1, 5), (2, 7), (3, 1), (4, 0), (5, 2), (6, 4), (7, 6)}
RATINGS, DIM, STEPS, LR, L2 = 20000, 2, 400, 0.05, 0.001
M32 = 0xFFFFFFFF


def mulberry32(seed):
    a = seed & M32

    def imul(x, y):
        return (x * y) & M32

    def nxt():
        nonlocal a
        a = (a + 0x6D2B79F5) & M32
        t = imul(a ^ (a >> 15), 1 | a)
        t = ((t + imul(t ^ (t >> 7), 61 | t)) & M32) ^ t
        return ((t ^ (t >> 14)) & M32) / 4294967296

    return nxt


g_of, h_of = np.divmod(np.arange(GENRES * GENRES), GENRES)
truth = MU + ALPHA[g_of] + BETA[h_of] + TASTE * np.cos(2 * np.pi / GENRES * (g_of - h_of))
truth += np.array([DELTA.get((g, h), 0.0) for g, h in zip(g_of, h_of)])
p_true = 1 / (1 + np.exp(-truth))
unseen = np.array([(g, h) in UNSEEN for g, h in zip(g_of, h_of)])

r = mulberry32(2016)
weights = np.where(g_of == h_of, 3, 1)
n_tr, k_tr, n_te, k_te = (np.zeros(GENRES * GENRES) for _ in range(4))
for _ in range(RATINGS):
    u = r() * weights.sum()
    c = 0
    while u >= weights[c]:
        u -= weights[c]
        c += 1
    like = 1 if r() < p_true[c] else 0
    held = r() < 0.2
    if unseen[c] or held:
        n_te[c] += 1; k_te[c] += like
    else:
        n_tr[c] += 1; k_tr[c] += like

init = mulberry32(11)
U0 = np.array([[init() - 0.5 for _ in range(DIM)] for _ in range(GENRES)])
V0 = np.array([[init() - 0.5 for _ in range(DIM)] for _ in range(GENRES)])


def fit(kind, crosses):
    mask = np.zeros(GENRES * GENRES)
    if kind != "deep":
        mask[list(crosses)] = 1
    P = {"w0": np.zeros(1), "a": np.zeros(GENRES), "b": np.zeros(GENRES), "c": np.zeros(GENRES * GENRES),
         "d0": np.zeros(1), "bu": np.zeros(GENRES), "bv": np.zeros(GENRES), "U": U0.copy(), "V": V0.copy()}
    M = {k: np.zeros_like(v) for k, v in P.items()}
    S = {k: np.zeros_like(v) for k, v in P.items()}
    N = n_tr.sum()

    def logits(P):
        z = np.zeros(GENRES * GENRES)
        if kind != "deep":
            z += P["w0"][0] + P["a"][g_of] + P["b"][h_of] + P["c"]
        if kind != "wide":
            z += P["d0"][0] + P["bu"][g_of] + P["bv"][h_of] + (P["U"][g_of] * P["V"][h_of]).sum(1)
        return z

    for t in range(1, STEPS + 1):
        e = (n_tr / (1 + np.exp(-logits(P))) - k_tr) / N
        G = {k: np.zeros_like(v) for k, v in P.items()}
        if kind != "deep":
            G["w0"][0] = e.sum(); np.add.at(G["a"], g_of, e); np.add.at(G["b"], h_of, e); G["c"] = e * mask
        if kind != "wide":
            G["d0"][0] = e.sum(); np.add.at(G["bu"], g_of, e); np.add.at(G["bv"], h_of, e)
            np.add.at(G["U"], g_of, e[:, None] * P["V"][h_of])
            np.add.at(G["V"], h_of, e[:, None] * P["U"][g_of])
            G["U"] += L2 * P["U"]; G["V"] += L2 * P["V"]
        for k in P:
            M[k] = 0.9 * M[k] + 0.1 * G[k]
            S[k] = 0.999 * S[k] + 0.001 * G[k] ** 2
            P[k] = P[k] - LR * (M[k] / (1 - 0.9 ** t)) / (np.sqrt(S[k] / (1 - 0.999 ** t)) + 1e-8)
    prob = 1 / (1 + np.exp(-logits(P)))

    def loss(cells):
        q = np.clip(prob[cells], 1e-12, 1 - 1e-12)
        return float(-(k_te[cells] * np.log(q) + (n_te[cells] - k_te[cells]) * np.log(1 - q)).sum() / n_te[cells].sum())

    return {"prob": prob.tolist(), "seen": loss(~unseen), "unseen": loss(unseen)}


seen_cells = [int(c) for c in np.nonzero(~unseen)[0]]
sets = {
    "none": [],
    "delta": [g * GENRES + h for g, h in DELTA],
    "delta+unseen": [g * GENRES + h for g, h in DELTA] + [3, 13],
    "row0": list(range(GENRES)),
    "seen": seen_cells,
}
out = {"train_n": n_tr.tolist(), "train_k": k_tr.tolist(), "test_n": n_te.tolist(), "test_k": k_te.tolist(),
       "p_true": p_true.tolist(), "fits": {}}
for name, cr in sets.items():
    out["fits"][name] = {"crosses": cr, **{k: fit(k, cr) for k in ["wide", "deep", "joint"]}}
    print(name, {k: (round(v["seen"], 4), round(v["unseen"], 4)) for k, v in out["fits"][name].items() if k != "crosses"})
json.dump(out, open("wide-crosses.fixture.json", "w"))

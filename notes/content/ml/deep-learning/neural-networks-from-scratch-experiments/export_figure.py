"""Train the figure's 4-4-3 iris network (seed 0 of train.py's iris config) and
write its weights, the standardization and a few test-set flowers, with the
loss and every gradient from the note's MLP class as the reference the
figure's tests compare against.

Run: python export_figure.py   (writes results/figure-net.json)
"""
import json

import numpy as np
from sklearn.datasets import load_iris
from sklearn.model_selection import train_test_split

from mlp import MLP

SEED, HIDDEN, EPOCHS, BATCH, LR = 0, 4, 200, 16, 0.05
iris = load_iris()
X, y = iris.data.astype(float), iris.target
idx = np.arange(len(y))
Xtr, Xte, ytr, yte, itr, ite = train_test_split(X, y, idx, test_size=0.25, stratify=y,
                                                random_state=SEED)
mu, sd = Xtr.mean(axis=0), Xtr.std(axis=0) + 1e-8
Str, Ste = (Xtr - mu) / sd, (Xte - mu) / sd
model = MLP(4, HIDDEN, 3, seed=SEED)
rng = np.random.default_rng(1000 + SEED)
for _ in range(EPOCHS):
    order = rng.permutation(len(Str))
    for s in range(0, len(order), BATCH):
        b = order[s:s + BATCH]
        _, g = model.loss_and_grads(Str[b], ytr[b])
        model.step(g, lr=LR)

logp, (z1, _) = model.forward(Ste)
pred = logp.argmax(1)
print("test acc", (pred == yte).mean(), "misclassified rows", ite[pred != yte].tolist())
p = np.exp(logp)
for r in np.argsort(ite):
    print(ite[r], iris.target_names[yte[r]], X[ite[r]].tolist(), "p", np.round(p[r], 3).tolist(),
          "active", (z1[r] > 0).astype(int).tolist())

flowers = []
for row in map(int, __import__("sys").argv[1:]):
    r = int(np.where(ite == row)[0][0])
    xs = Ste[r:r + 1]
    loss, g = model.loss_and_grads(xs, yte[r:r + 1])
    # input gradient, from the same chain: dL/dx = W1^T dz1
    lp, (zz1, _) = model.forward(xs)
    dz2 = np.exp(lp); dz2[0, yte[r]] -= 1
    dz1 = (dz2 @ model.W2) * (zz1 > 0)
    gx = (dz1 @ model.W1)[0]
    flowers.append({"row": row, "species": int(yte[r]), "cm": X[row].tolist(),
                    "x": xs[0].tolist(), "loss": float(loss),
                    "p": np.exp(lp)[0].tolist(),
                    "grads": {k: v.tolist() for k, v in g.items()}, "gx": gx.tolist()})
json.dump({"seed": SEED, "test_acc": float((pred == yte).mean()),
           "features": iris.feature_names, "classes": iris.target_names.tolist(),
           "mu": mu.tolist(), "sd": sd.tolist(),
           "W1": model.W1.tolist(), "b1": model.b1.tolist(),
           "W2": model.W2.tolist(), "b2": model.b2.tolist(), "flowers": flowers},
          open("results/figure-net.json", "w"), indent=1)

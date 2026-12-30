"""Turn scikit-learn's bundled digits data into a contextual-bandit problem.

Contexts are the held-out half of the 1,797 8x8 digit images, actions are the
10 class labels, and the reward of action a on image x is 1 if a is x's label
and 0 otherwise (the supervised-to-bandit conversion of Dudik, Langford and Li
2011). Two multinomial logistic regressions trained on the other half define
the policies:

  production model: 4 PCA features   -> the logging policy (epsilon-greedy)
  candidate model:  16 PCA features  -> the target policy (greedy)

The reward model used by DM and DR sees the first D_REWARD PCA features,
quantized to 1/40 so that the figure and this harness read identical
numbers.

  python prep.py               # writes ope-digits.json (split 0)
  python prep.py --split 3     # prints the summary for another split
"""
import argparse, base64, json
import numpy as np
from sklearn.datasets import load_digits
from sklearn.decomposition import PCA
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split

D_REWARD = 8
SCALE = 40


def make(split=0, parts=16):
    """parts: how many of the 16 PCA features the candidate model uses."""
    d = load_digits()
    X, y = d.data / 16.0, d.target
    Xtr, Xev, ytr, yev = train_test_split(X, y, test_size=0.5, stratify=y, random_state=split)
    pca = PCA(16, random_state=0).fit(Xtr)
    Ztr, Zev = pca.transform(Xtr), pca.transform(Xev)
    cand = LogisticRegression(max_iter=5000).fit(Ztr[:, :parts], ytr).predict(Zev[:, :parts])
    prod = LogisticRegression(max_iter=5000).fit(Ztr[:, :4], ytr).predict(Zev[:, :4])
    q = np.clip(np.rint(Zev[:, :D_REWARD] * SCALE), -127, 127).astype(np.int8)
    return dict(y=yev.astype(int), prod=prod.astype(int), cand=cand.astype(int), q=q)


def to_json(m):
    return {
        "source": "scikit-learn load_digits (UCI optdigits test set), held-out half, split 0",
        "K": 10,
        "N": int(len(m["y"])),
        "D": D_REWARD,
        "scale": SCALE,
        "label": "".join(map(str, m["y"])),
        "prod": "".join(map(str, m["prod"])),
        "cand": "".join(map(str, m["cand"])),
        "feat": base64.b64encode(m["q"].tobytes()).decode(),
    }


def from_json(j):
    q = np.frombuffer(base64.b64decode(j["feat"]), dtype=np.int8).reshape(j["N"], j["D"])
    dig = lambda s: np.array([int(c) for c in s])
    return dict(y=dig(j["label"]), prod=dig(j["prod"]), cand=dig(j["cand"]), q=q, scale=j["scale"], K=j["K"])


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", type=int, default=0)
    a = ap.parse_args()
    m = make(a.split)
    acc = lambda p: (p == m["y"]).mean()
    print(f"split {a.split}: N={len(m['y'])} candidate acc {acc(m['cand']):.4f} production acc {acc(m['prod']):.4f} "
          f"disagree {(m['cand'] != m['prod']).mean():.4f} |q|max {np.abs(m['q']).max()}")
    if a.split == 0:
        with open("ope-digits.json", "w") as f:
            json.dump(to_json(m), f, separators=(",", ":"))

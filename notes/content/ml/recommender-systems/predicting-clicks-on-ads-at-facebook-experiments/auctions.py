"""How often does an uncorrected click model pick another ad?

    python auctions.py   # reads results/figure-hist.json, writes results/auctions.json

A simulation. Each auction draws ten of the 60,000 recorded predictions at
random and gives each a made-up bid, log-normal around 1. The corrected
prediction stands for the true rate, so this isolates the effect of leaving
the correction out. 20,000 auctions for each of the five recorded runs.
"""
import json, os, numpy as np

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "results")
ADS, AUCTIONS = 10, 20_000

def one(h, bin_width, spread):
    rng = np.random.default_rng(h["seed"])
    n = np.array(h["n"])
    logit = (h["lo"] + np.arange(len(n)) + 0.5) * bin_width
    z = rng.choice(logit, size=(AUCTIONS, ADS), p=n / n.sum())
    bid = np.exp(rng.normal(0, spread, z.shape))
    p = 1 / (1 + np.exp(-z))
    q = 1 / (1 + np.exp(-(z + np.log(h["w"]))))
    seen, true = (bid * p).argmax(1), (bid * q).argmax(1)
    got = np.take_along_axis(bid * q, seen[:, None], 1)[:, 0]
    best = np.take_along_axis(bid * q, true[:, None], 1)[:, 0]
    wrong = seen != true
    typical = np.median(1 - got[wrong] / best[wrong]) if wrong.any() else 0
    return wrong.mean(), 1 - got.sum() / best.sum(), typical

if __name__ == "__main__":
    d = json.load(open(os.path.join(OUT, "figure-hist.json")))
    rows = []
    for spread in (0.5, 1.0):
        for w in d["rates"]:
            r = np.array([one(h, d["bin"], spread) for h in d["hist"] if h["w"] == w])
            rows.append({"spread": spread, "w": w, "other_winner": r[:, 0].mean(), "range": r[:, 0].round(4).tolist(),
                         "value_lost": r[:, 1].mean(), "typical_loss_when_wrong": r[:, 2].mean()})
            print({k: v if isinstance(v, list) else round(float(v), 4) for k, v in rows[-1].items()})
    with open(os.path.join(OUT, "auctions.json"), "w") as f:
        json.dump({"ads": ADS, "auctions_per_seed": AUCTIONS, "rows": rows}, f, indent=1)

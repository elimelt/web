"""How often does an uncorrected click model pick another ad?

    python auctions.py   # writes results/auctions.json

A simulation on the Open Bandit sample. Each auction takes one recorded
impression and lets ten different items of its campaign compete for it: same
user, same position, same time, only the item's own features change. Each item
gets a made-up bid, log-normal around 1. The model is run.py's linear model,
trained on the other folds with one non-click in forty kept. Its corrected
prediction stands for the true rate, so this isolates the effect of leaving the
correction out. For comparison, "strangers" lets ten random impressions compete
instead, which mixes ten users in one auction and
makes mistakes look more frequent.
"""
import json, os
import numpy as np, pandas as pd
from common import DATA, GROUPS, load, recalibrate
from models import fit_lr, raw_design
from run import C_LR, OUT, SEEDS, downsample, folds

ADS, PER_FOLD, KEEP, SPREADS = 10, 4_000, 1 / 40, (0.5, 1.0)
ITEM = ["i0", "i1", "i2", "i3"]


def affinities():
    """Past clicks of each impression's user on each item, in load()'s order."""
    out = []
    for pol in ("random", "bts"):
        for c in ("all", "men", "women"):
            d = pd.read_csv(os.path.join(DATA, f"{pol}_{c}_{c}.csv"), index_col=0)
            cols = sorted((k for k in d if k.startswith("user-item_affinity_")), key=lambda k: int(k.rsplit("_", 1)[1]))
            out += list(d[cols].to_numpy())
    return out


def compete(d, rows, aff, items, rng):
    """Ten rows per auction: the same impression with ten different items."""
    out = d.iloc[np.repeat(rows, ADS)].reset_index(drop=True)
    pick = np.concatenate([rng.choice(len(aff[r]), ADS, replace=False) for r in rows])
    out["item"] = out.campaign + "_" + pick.astype(str)
    out[ITEM] = items.loc[out.item, ITEM].to_numpy()
    out["aff_item"] = [aff[r][k] for r, k in zip(np.repeat(rows, ADS), pick)]
    out["i0"] = out["i0"].astype(float)
    return out


def outcome(p, te, spread, rng):
    p = p.reshape(-1, ADS)
    past, again = ((te[c].to_numpy() > 0).reshape(-1, ADS) for c in ("aff_total", "aff_item"))
    q, bid = recalibrate(p, KEEP), np.exp(rng.normal(0, spread, p.shape))
    seen, true = (bid * p).argmax(1), (bid * q).argmax(1)
    at = np.arange(len(p))
    got, best = (bid * q)[at, seen], (bid * q)[at, true]
    wrong, lost = seen != true, best - got
    return {"other_winner": wrong.mean(), "value_lost": 1 - got.sum() / best.sum(),
            "typical_loss_when_wrong": np.median(1 - got[wrong] / best[wrong]),
            # Why the average mistake is dear: what its view was worth, against an average view,
            # and the shares of views and of the loss where the user has a recorded click,
            # or has one on the very item that should have won.
            "worth_when_wrong": best[wrong].mean() / best.mean(),
            "views_with_past_clicks": past[at, true].mean(),
            "loss_with_past_clicks": lost[past[at, true]].sum() / lost.sum(),
            "loss_clicked_before": lost[again[at, true]].sum() / lost.sum()}


if __name__ == "__main__":
    d, aff = load(), affinities()
    items = d.drop_duplicates("item").set_index("item")
    y, (cats, nums), rows = d.click.to_numpy(), GROUPS["all"], []
    for seed in SEEDS:
        preds, shown = {"same": [], "strangers": []}, {"same": [], "strangers": []}
        for f, (tri, tei) in enumerate(folds(d, seed)):
            tr = downsample(d.iloc[tri], KEEP, np.random.default_rng(10_000 * seed + 100 * f + 7))
            rng = np.random.default_rng([seed, f])
            sets = {"same": compete(d, rng.choice(tei, PER_FOLD, replace=False), aff, items, rng),
                    "strangers": d.iloc[rng.choice(tei, PER_FOLD * ADS)]}
            for name, te in sets.items():
                Xtr, Xte = raw_design(tr, te, cats, nums)
                shown[name].append(te[["aff_total", "aff_item"]])
                preds[name].append(fit_lr(Xtr, tr.click, C_LR).predict_proba(Xte)[:, 1])
        for name, p in preds.items():
            p, te = np.concatenate(p), pd.concat(shown[name])
            for s in SPREADS:
                r = {k: float(v) for k, v in outcome(p, te, s, np.random.default_rng([seed, 99])).items()}
                rows.append({"seed": seed, "ads": name, "spread": s, **r})
                print(rows[-1], flush=True)
    t = pd.DataFrame(rows)
    mean = t.groupby(["ads", "spread"]).mean().drop(columns="seed").reset_index().to_dict("records")
    print(pd.DataFrame(mean))
    with open(os.path.join(OUT, "auctions.json"), "w") as fh:
        json.dump({"ads": ADS, "auctions_per_seed": 5 * PER_FOLD, "keep": KEEP, "mean": mean, "rows": rows}, fh, indent=1)

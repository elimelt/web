"""Shared loading and metrics for the OBD click experiments."""
import numpy as np, pandas as pd, os

DATA = os.environ.get("OBD_DIR", os.path.join(os.path.dirname(__file__), "..", "data"))
CAMPAIGNS = ["all", "men", "women"]
POLICIES = ["random", "bts"]

def load():
    frames = []
    for pol in POLICIES:
        for c in CAMPAIGNS:
            d = pd.read_csv(os.path.join(DATA, f"{pol}_{c}_{c}.csv"), index_col=0)
            ic = pd.read_csv(os.path.join(DATA, f"{pol}_{c}_item_context.csv"), index_col=0)
            aff = d[[k for k in d.columns if k.startswith("user-item_affinity_")]].to_numpy()
            out = pd.DataFrame({
                "click": d.click.to_numpy(),
                "position": d.position.astype(str).to_numpy(),
                "campaign": c,
                "item": c + "_" + d.item_id.astype(str),
                "hour": pd.to_datetime(d.timestamp).dt.hour.astype(str).to_numpy(),
                "dow": pd.to_datetime(d.timestamp).dt.dayofweek.astype(str).to_numpy(),
            })
            for k in range(4):
                out[f"u{k}"] = d[f"user_feature_{k}"].to_numpy()
            ic = ic.set_index("item_id")
            out["i0"] = ic.loc[d.item_id, "item_feature_0"].to_numpy()
            for k in (1, 2, 3):
                out[f"i{k}"] = ic.loc[d.item_id, f"item_feature_{k}"].to_numpy()
            # historical: affinity of this user for the shown item, and the user's total
            out["aff_item"] = aff[np.arange(len(d)), d.item_id.to_numpy()]
            out["aff_total"] = aff.sum(1)
            out["aff_nnz"] = (aff > 0).sum(1)
            frames.append(out)
    return pd.concat(frames, ignore_index=True)

CAT_CTX = ["position", "campaign", "item", "hour", "dow", "u0", "u1", "u2", "u3", "i1", "i2", "i3"]
NUM_CTX = ["i0"]
NUM_HIST = ["aff_item", "aff_total", "aff_nnz"]
GROUPS = {"all": (CAT_CTX, NUM_CTX + NUM_HIST), "contextual": (CAT_CTX, NUM_CTX), "historical": ([], NUM_HIST)}

def ne(y, p):
    p = np.clip(p, 1e-12, 1 - 1e-12)
    h = -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))
    b = y.mean()
    return h / -(b * np.log(b) + (1 - b) * np.log(1 - b))

def calibration(y, p):
    return p.mean() / y.mean()

def recalibrate(p, w):
    return p / (p + (1 - p) / w)
